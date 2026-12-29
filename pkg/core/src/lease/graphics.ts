import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Option } from "effect"

import { spawn } from "../state/process.ts"

/** A graphics card and how much of it is in use; a figure its driver does not give is absent. */
export interface GraphicsCard {
  readonly name: string
  readonly memoryUsedMiB?: number
  readonly memoryTotalMiB?: number
  readonly busyPercent?: number
}

type Environment = Readonly<Record<string, string>>
type Cards = Effect.Effect<ReadonlyArray<GraphicsCard> | undefined>

const MIB = 1024 ** 2

/** A card with only the figures that are finite numbers; the memory comes in bytes. */
const card = (
  name: string,
  usedBytes: number | undefined,
  totalBytes: number | undefined,
  busyPercent: number | undefined,
): GraphicsCard => ({
  name,
  ...(Number.isFinite(usedBytes) ? { memoryUsedMiB: Number(usedBytes) / MIB } : {}),
  ...(Number.isFinite(totalBytes) ? { memoryTotalMiB: Number(totalBytes) / MIB } : {}),
  ...(Number.isFinite(busyPercent) ? { busyPercent: Number(busyPercent) } : {}),
})

/** What a program prints, or undefined when it is missing, fails or takes over 10 seconds. */
const output = (program: string, args: ReadonlyArray<string>, env: Environment, cwd = "/") =>
  spawn(program, args, { cwd, env }).pipe(
    Effect.map(({ code, stdout }) => (code === 0 ? new TextDecoder().decode(stdout) : undefined)),
    Effect.timeoutOption("10 seconds"),
    Effect.map(Option.getOrUndefined),
    Effect.catchDefect(() => Effect.succeed(undefined)),
  )

/** Reads the output of the `nvidia-smi` query in {@link nvidiaCards}. */
export const parseNvidiaCards = (text: string): ReadonlyArray<GraphicsCard> =>
  text.split("\n").flatMap((line) => {
    const [busy, total, used, ...name] = line
      .split(",")
      .map((part) => part.trim())
      .toReversed()
    return name.length === 0
      ? []
      : [
          card(
            name.toReversed().join(", "),
            Number(used || Number.NaN) * MIB,
            Number(total || Number.NaN) * MIB,
            Number(busy || Number.NaN),
          ),
        ]
  })

const nvidiaCards = (env: Environment): Cards =>
  output(
    "nvidia-smi",
    ["--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
    env,
  ).pipe(Effect.map((text) => (text === undefined ? undefined : parseNvidiaCards(text))))

const NVIDIA = "0x10de"
const VENDORS: Readonly<Record<string, string>> = {
  "0x1002": "AMD",
  "0x8086": "Intel",
  [NVIDIA]: "NVIDIA",
}

/**
 * The cards the Linux kernel lists under `folder`, with their vendor. The amdgpu driver also says
 * how busy a card is and how much of its memory is in use; the Intel drivers and nouveau do not.
 */
export const kernelCards = (folder: string) =>
  Effect.gen(function* () {
    const entries = yield* Effect.tryPromise(() => readdir(folder)).pipe(
      Effect.orElseSucceed((): Array<string> => []),
    )
    const read = (entry: string, file: string) =>
      Effect.tryPromise(() => readFile(join(folder, entry, "device", file), "utf8")).pipe(
        Effect.map((text) => text.trim()),
        Effect.orElseSucceed(() => ""),
      )
    const figure = (text: string) => (text === "" ? undefined : Number(text))
    const found = yield* Effect.forEach(
      // A `card0-HDMI-A-1` is a connector of the card, not a card.
      entries.filter((entry) => /^card\d+$/.test(entry)).toSorted(),
      (entry) =>
        Effect.gen(function* () {
          const vendor = yield* read(entry, "vendor")
          if (vendor === "") return []
          const device = yield* read(entry, "device")
          const id = `${vendor}:${device}`.replaceAll("0x", "")
          return [
            {
              vendor,
              card: card(
                `${VENDORS[vendor] ?? "Graphics"} card ${id}`,
                figure(yield* read(entry, "mem_info_vram_used")),
                figure(yield* read(entry, "mem_info_vram_total")),
                figure(yield* read(entry, "gpu_busy_percent")),
              ),
            },
          ]
        }),
    )
    return found.flat()
  })

const linuxCards = (env: Environment): Cards =>
  Effect.gen(function* () {
    const [nvidia, kernel] = yield* Effect.all([nvidiaCards(env), kernelCards("/sys/class/drm")], {
      concurrency: "unbounded",
    })
    const named = nvidia ?? []
    // NVIDIA's own tool says more about its cards than the kernel does, so each is listed once.
    const rest = kernel.filter(({ vendor }) => vendor !== NVIDIA || named.length === 0)
    const cards = [...named, ...rest.map((row) => row.card)]
    return cards.length === 0 ? undefined : cards
  })

/**
 * Reads what `ioreg` prints for the graphics accelerators of a Mac. An Apple chip shares the
 * machine's memory, so it has a figure for the memory in use and none for a total.
 */
export const parseMacCards = (text: string): ReadonlyArray<GraphicsCard> =>
  text
    .split(/^\+-o /m)
    .slice(1)
    .map((entry) => {
      const figure = (name: string) => {
        const found = new RegExp(`"${name}"\\s*=\\s*(\\d+)`).exec(entry)?.[1]
        return found === undefined ? undefined : Number(found)
      }
      const total = figure("VRAM,totalMB")
      return card(
        /"model"\s*=\s*<?"([^"]+)"/.exec(entry)?.[1] ?? /^[^\s<]+/.exec(entry)?.[0] ?? "Graphics",
        figure("vramUsedBytes") ?? figure("In use system memory"),
        total === undefined ? undefined : total * MIB,
        figure("Device Utilization %"),
      )
    })

const macCards = (env: Environment): Cards =>
  output("/usr/sbin/ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"], env).pipe(
    Effect.map((text) => (text === undefined ? undefined : parseMacCards(text))),
  )

/**
 * The machine's graphics cards of any maker, as the operating system reports them (NVIDIA's own
 * tool on Linux for its cards). Undefined where nothing answers, which says nothing about whether a
 * card is there.
 */
export const graphicsCards = (
  env: Environment,
  platform: NodeJS.Platform = process.platform,
): Cards => (platform === "darwin" ? macCards(env) : linuxCards(env))
