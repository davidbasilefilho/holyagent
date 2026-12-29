import { release } from "node:os"

import type { CapabilityForm } from "../config/capabilities.ts"
import type { ScreenForm, SystemScreen } from "../domain/route.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { type Env, firstNonEmpty, hasDisplay } from "./environment.ts"
import { describeScreen, systemScreen } from "./screen.ts"

/** The forms `--form` accepts; the `system` form is only detected, as it needs the screen. */
export const FORM_CHOICES = ["headless", "normal"] as const

/** How the form was chosen: named by `--form`, detected from the machine, or the caller's default. */
export interface FormChoice {
  /** The form every capability is applied in. */
  readonly form: CapabilityForm
  /**
   * `flag` for `--form`, `detected` from the machine, `default` when nothing asked (the normal
   * form).
   */
  readonly source: "flag" | "detected" | "default"
  /** Why, in a phrase: the flag, or what the machine showed. */
  readonly reason: string
}

/** The choice of a caller that neither passes `--form` nor detects: the normal form. */
export const DEFAULT_FORM_CHOICE: FormChoice = {
  form: "normal",
  source: "default",
  reason: "no form was asked for",
}

/**
 * Whether the run is in CI: `CI` holds a truthy value. Empty, `0`, `false`, `no` and `off` (in any
 * case) count as unset, as the variable is often exported as a negative on a desktop.
 */
export const inCi = (env: Env): boolean => {
  const value = env["CI"]?.trim().toLowerCase()
  return value !== undefined && !["", "0", "false", "no", "off"].includes(value)
}

/** A host-level gate shared by browser handoffs and local toolchain preparation. */
export const localGraphicalHostUnavailable = (
  env: Env,
  platform: string = process.platform,
  kernel: string = release(),
): "remote" | "no-display" | undefined => {
  const remote = [
    "SSH_CLIENT",
    "SSH_CONNECTION",
    "SSH_TTY",
    "WSL_DISTRO_NAME",
    "WSL_INTEROP",
    "CODEX_CAAS_SESSION_ID",
  ]
  if (
    inCi(env) ||
    inCloudSession(env) ||
    remote.some((name) => firstNonEmpty(env[name]) !== undefined) ||
    (platform === "linux" && /microsoft|wsl/i.test(kernel))
  )
    return "remote"
  if (
    !["darwin", "linux"].includes(platform) ||
    !hasDisplay(env, platform) ||
    (platform === "linux" &&
      !firstNonEmpty(env.WAYLAND_DISPLAY) &&
      !/^(?:unix)?:\d+(?:\.\d+)?$/.test(env.DISPLAY ?? ""))
  )
    return "no-display"
  return undefined
}

const withoutSystemScreen = (env: Env, platform: string): FormChoice => {
  if (inCloudSession(env))
    return { form: "headless", source: "detected", reason: "a claude.ai cloud session" }
  if (inCi(env)) return { form: "headless", source: "detected", reason: "CI is set" }
  if (!hasDisplay(env, platform))
    return { form: "headless", source: "detected", reason: "no DISPLAY or WAYLAND_DISPLAY is set" }
  return { form: "normal", source: "detected", reason: "a graphical session is available" }
}

/**
 * Picks the form from the machine: `system` where the system gives agents a screen of their own
 * ({@link systemScreen}), whatever else holds; `headless` in a claude.ai cloud session, when `CI`
 * is set to a truthy value ({@link inCi}), and where there is no graphical session ({@link
 * hasDisplay}); `normal` otherwise. Setup, doctor, dispatch and Pi all choose this way, so they
 * agree.
 */
export const detectForm = (
  env: Env,
  platform: string = process.platform,
  cwd: string = process.cwd(),
): FormChoice => {
  const screen = systemScreen(env, cwd)
  return screen === undefined
    ? withoutSystemScreen(env, platform)
    : {
        form: "system",
        source: "detected",
        reason: `agents have a screen of their own: ${describeScreen(screen)}`,
      }
}

/** The form of the machine for Pi's screen specialists, with the screen the system gives agents. */
export interface ScreenExecution {
  readonly screenForm: ScreenForm
  readonly systemScreen?: SystemScreen
}

/** The {@link ScreenExecution} of the machine, by the rule of {@link detectForm}. */
export const screenExecution = (
  env: Env,
  cwd: string = process.cwd(),
  platform: string = process.platform,
): ScreenExecution => {
  const screen = systemScreen(env, cwd)
  return screen === undefined
    ? { screenForm: withoutSystemScreen(env, platform).form }
    : { screenForm: "system", systemScreen: screen }
}

/** The form `--form` names, or the detected one when the flag is absent. */
export const chooseForm = (
  env: Env,
  flag: CapabilityForm | undefined,
  platform: string = process.platform,
  cwd: string = process.cwd(),
): FormChoice =>
  flag === undefined
    ? detectForm(env, platform, cwd)
    : { form: flag, source: "flag", reason: `--form ${flag}` }

/** A form choice as a phrase for a report line: `headless (detected: CI is set)`. */
export const describeForm = (choice: FormChoice): string =>
  choice.source === "flag"
    ? `${choice.form} (set by ${choice.reason})`
    : choice.source === "detected"
      ? `${choice.form} (detected: ${choice.reason})`
      : choice.form
