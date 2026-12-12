import { Effect } from "effect"

import type { Harness } from "./folder.ts"

type Env = Readonly<Record<string, string | undefined>>

// The settings module carries the config schema, so only a command that writes a telemetry setting
// loads it.
const settings = () => Effect.promise(() => import("@holyagent/core/config/settings.ts"))

// The marker functions are small and need no git, so they load apart from the repository.
const marker = () => Effect.promise(() => import("./marker.ts"))

/**
 * Writes `telemetry.<name>` in the user's config: the integration's own override when the file sets
 * one (it would win over the shared value), else the shared setting. A project file is not read: it
 * never decides telemetry. Resolves to whether the file changed.
 */
export const writeTelemetrySetting = (
  env: Env,
  integration: Harness,
  name: "enable" | "autosync",
  value: boolean,
) =>
  Effect.gen(function* () {
    const core = yield* settings()
    const sources = { env, root: undefined }
    const view = yield* core.settingsView(sources, integration)
    const overridden =
      view.rows.find(({ key }) => key.path === `telemetry.${name}`)?.overrides[integration] !==
      undefined
    const key = yield* core.requireSetting(
      overridden ? `${integration}.telemetry.${name}` : `telemetry.${name}`,
    )
    return (yield* core.setSetting(sources, "user", key, value)).changed
  })

/** What {@link setRecording} did. */
export interface RecordingChange {
  /** Whether the config file changed. */
  readonly changed: boolean
  /** Set when the config could not take the setting and the marker file stopped recording. */
  readonly hint?: string
}

/**
 * Turns recording on or off as `telemetry on` and `telemetry off` do: writes `telemetry.enable`
 * (see {@link writeTelemetrySetting}). Turning it on removes an older `off` marker once the setting
 * is written, so a refused write leaves recording as it was. Turning it off falls back to the
 * marker when the config cannot take the setting (a key this version does not know, a file that is
 * not JSON), so that a config problem never keeps recording on, and says so in `hint`.
 */
export const setRecording = (env: Env, harness: Harness, folder: string, on: boolean) =>
  on
    ? writeTelemetrySetting(env, harness, "enable", true).pipe(
        Effect.tap(() => marker().pipe(Effect.flatMap(({ clearMarker }) => clearMarker(folder)))),
        Effect.map((changed): RecordingChange => ({ changed })),
      )
    : writeTelemetrySetting(env, harness, "enable", false).pipe(
        Effect.map((changed): RecordingChange => ({ changed })),
        Effect.catch((error) =>
          marker().pipe(
            Effect.flatMap(({ writeMarker }) => writeMarker(folder)),
            Effect.as<RecordingChange>({
              changed: true,
              hint: `${error instanceof Error ? error.message : String(error)}. Recording is stopped with a marker file instead; fix the config, then run \`holyagent telemetry on\`.`,
            }),
          ),
        ),
      )
