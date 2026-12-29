import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  graphicsCards,
  kernelCards,
  parseMacCards,
  parseNvidiaCards,
} from "../src/lease/graphics.ts"

test("an NVIDIA card keeps the figures it has", () => {
  expect(
    parseNvidiaCards("Card A, 2048, 8192, 35\nCard B, [N/A], 8192, 0\nNo devices were found\n\n"),
  ).toEqual([
    { name: "Card A", memoryUsedMiB: 2048, memoryTotalMiB: 8192, busyPercent: 35 },
    { name: "Card B", memoryTotalMiB: 8192, busyPercent: 0 },
  ])
})

test("the Linux kernel gives the use of an AMD card and the name of an Intel one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "holyagent-drm-"))
  const write = async (entry: string, files: Record<string, string>) => {
    await mkdir(join(folder, entry, "device"), { recursive: true })
    await Promise.all(
      Object.entries(files).map(([name, text]) =>
        Bun.write(join(folder, entry, "device", name), `${text}\n`),
      ),
    )
  }
  await write("card1", {
    vendor: "0x1002",
    device: "0x7590",
    mem_info_vram_used: String(4 * 1024 ** 3),
    mem_info_vram_total: String(16 * 1024 ** 3),
    gpu_busy_percent: "37",
  })
  await write("card1-HDMI-A-1", { vendor: "0x1002" })
  await write("card2", { vendor: "0x8086", device: "0x56a0" })
  const cards = await Effect.runPromise(kernelCards(folder))
  await rm(folder, { recursive: true, force: true })
  expect(cards.map(({ card }) => card)).toEqual([
    { name: "AMD card 1002:7590", memoryUsedMiB: 4096, memoryTotalMiB: 16_384, busyPercent: 37 },
    { name: "Intel card 8086:56a0" },
  ])
})

test("a Mac gives an Apple chip without a total and a separate card with one", () => {
  const text = `+-o AGXAcceleratorG14G  <class AGXAcceleratorG14G, id 0x1, registered>
    {
      "model" = "Apple M2"
      "PerformanceStatistics" = {"In use system memory"=1073741824,"Alloc system memory"=5,"Device Utilization %"=12}
    }

+-o AMDRadeonX6000_Accelerator  <class AMDRadeonX6000_Accelerator, id 0x2, registered>
    {
      "PerformanceStatistics" = {"vramUsedBytes"=2147483648,"Device Utilization %"=40}
      "VRAM,totalMB" = 8192
    }
`
  expect(parseMacCards(text)).toEqual([
    { name: "Apple M2", memoryUsedMiB: 1024, busyPercent: 12 },
    {
      name: "AMDRadeonX6000_Accelerator",
      memoryUsedMiB: 2048,
      memoryTotalMiB: 8192,
      busyPercent: 40,
    },
  ])
})

// The parsers above read samples, so this is what shows that the system's own probe runs.
test.if(process.platform !== "linux")(
  "the system answers the question about its cards",
  async () => {
    const env = Object.fromEntries(
      Object.entries(process.env).filter((entry): entry is [string, string] => !!entry[1]),
    )
    expect(await Effect.runPromise(graphicsCards(env))).toBeArray()
  },
  30_000,
)
