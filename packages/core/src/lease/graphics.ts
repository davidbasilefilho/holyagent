import { readdir, readFile } from "node:fs/promises"
import { join, win32 } from "node:path"

import { Effect, Option, Schema } from "effect"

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
    // PowerShell alone can take over five seconds to start on a busy machine.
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
 * The adapters DirectX knows, from the registry, with Windows' own counters of the memory and the
 * engines in use. These classes keep their English names in every language of Windows, unlike the
 * paths of `Get-Counter`. Numbers go out as text, because PowerShell writes a large one as it
 * likes.
 */
const WINDOWS_PROBE = `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'SilentlyContinue'
$counters = 'Win32_PerfFormattedData_GPUPerformanceCounters_'
$adapters = @(Get-ChildItem 'HKLM:\\SOFTWARE\\Microsoft\\DirectX' | ForEach-Object { Get-ItemProperty $_.PSPath } |
  Where-Object { $_.Description -and $null -ne $_.AdapterLuid } |
  ForEach-Object { @{ name = "$($_.Description)"; luid = "$($_.AdapterLuid)"; total = "$($_.DedicatedVideoMemory)"; vendor = "$($_.VendorId)" } })
$memory = @(Get-CimInstance ($counters + 'GPUAdapterMemory') |
  ForEach-Object { @{ name = "$($_.Name)"; value = "$($_.DedicatedUsage)" } })
$engines = @(Get-CimInstance ($counters + 'GPUEngine') | Where-Object { $_.UtilizationPercentage -gt 0 } |
  ForEach-Object { @{ name = "$($_.Name)"; value = "$($_.UtilizationPercentage)" } })
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
ConvertTo-Json -Compress -Depth 3 @{ adapters = $adapters; memory = $memory; engines = $engines }
exit 0
`

const Counter = Schema.Struct({ name: Schema.String, value: Schema.String })
const WindowsProbe = Schema.fromJsonString(
  Schema.Struct({
    adapters: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        luid: Schema.String,
        total: Schema.String,
        vendor: Schema.String,
      }),
    ),
    memory: Schema.Array(Counter),
    engines: Schema.Array(Counter),
  }),
)

/** Microsoft's vendor id, in decimal: the adapter that draws on the processor, not a card. */
const SOFTWARE_VENDOR = "5140"

/**
 * The adapter id as the counters write it, `luid_0x00000000_0x0000d1c2_`, from the registry's
 * number.
 */
const luidOf = (value: string): string => {
  const luid = BigInt.asUintN(64, BigInt(/^-?\d+$/.test(value) ? value : 0))
  const part = (half: bigint) => half.toString(16).padStart(8, "0")
  return `luid_0x${part(luid >> 32n)}_0x${part(luid & 0xffff_ffffn)}_`
}

/**
 * Reads what {@link WINDOWS_PROBE} prints. A card is as busy as its busiest engine (3D, copy,
 * video), summed over the programs that use it, which is the figure of the Task Manager. The
 * registry keeps adapters that are gone, so one without a counter is left out where there are
 * counters.
 */
export const parseWindowsCards = (text: string) =>
  Schema.decodeUnknownEffect(WindowsProbe)(text, { onExcessProperty: "error" }).pipe(
    Effect.map(({ adapters, memory, engines }): ReadonlyArray<GraphicsCard> =>
      adapters
        .filter(({ vendor }) => vendor !== SOFTWARE_VENDOR)
        .flatMap(({ name, luid, total }) => {
          const id = luidOf(luid)
          const own = (rows: ReadonlyArray<typeof Counter.Type>) =>
            rows.filter((row) => row.name.toLowerCase().includes(id))
          const used = own(memory)
          if (memory.length > 0 && used.length === 0) return []
          const busy = new Map<string, number>()
          for (const row of own(engines)) {
            const engine = row.name.toLowerCase().split(id)[1] ?? ""
            busy.set(engine, (busy.get(engine) ?? 0) + Number(row.value))
          }
          return [
            card(
              name,
              used.length === 0 ? undefined : used.reduce((sum, row) => sum + Number(row.value), 0),
              Number(total) > 0 ? Number(total) : undefined,
              memory.length === 0 ? undefined : Math.min(100, Math.max(0, ...busy.values())),
            ),
          ]
        }),
    ),
  )

const windowsCards = (env: Environment): Cards =>
  Effect.gen(function* () {
    const system = env["SystemRoot"] ?? env["SYSTEMROOT"] ?? ""
    const text = !win32.isAbsolute(system)
      ? undefined
      : yield* output(
          win32.join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
          [
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-EncodedCommand",
            Buffer.from(WINDOWS_PROBE, "utf16le").toString("base64"),
          ],
          env,
          system,
        )
    const cards =
      text === undefined
        ? undefined
        : yield* parseWindowsCards(text).pipe(Effect.orElseSucceed(() => undefined))
    return cards === undefined || cards.length === 0 ? ((yield* nvidiaCards(env)) ?? cards) : cards
  })

/**
 * The machine's graphics cards of any maker, as the operating system reports them (NVIDIA's own
 * tool on Linux for its cards). Undefined where nothing answers, which says nothing about whether a
 * card is there.
 */
export const graphicsCards = (
  env: Environment,
  platform: NodeJS.Platform = process.platform,
): Cards =>
  platform === "win32" ? windowsCards(env) : platform === "darwin" ? macCards(env) : linuxCards(env)
