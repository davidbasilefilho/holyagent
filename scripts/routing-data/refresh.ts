/**
 * Refreshes the routing dataset (docs/routing-data-refresh.md): reads each component benchmark from
 * its own publisher and the cost from MyPriors in headless Chromium, computes the index by AA's
 * method and writes the four CSVs. Never run by `verify`: it needs the network and Playwright,
 * which is resolved from the environment and is not a dependency.
 *
 * Usage: bun scripts/routing-data/refresh.ts <workdir> [outdir] workdir a new or empty scratch
 * directory for the page dumps (untrusted downloaded content) outdir where the CSVs go (default
 * packages/core/src/routing/data)
 */
import { mkdir, readdir } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { cognitionAllLevels, dump, withBrowser } from "./browser.ts"
import { buildCsv, MYPRIORS_SLUGS } from "./build.ts"
import {
  aaVariants,
  cognitionPayload,
  flightText,
  myPriorsCosts,
  scaleVariants,
  terminalBenchEntries,
  type MyPriorsCosts,
} from "./extract.ts"

const SOURCES = {
  aaMethod: "https://artificialanalysis.ai/methodology/coding-agents-benchmarking",
  aaIndex: "https://artificialanalysis.ai/agents/coding-agents",
  cognition: "https://cognition.com/frontiercode",
  terminalBench:
    "https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0",
  scale: "https://labs.scale.com/leaderboard/swe-atlas",
} as const

const [workArg, outArg] = Bun.argv.slice(2)
if (workArg === undefined) {
  console.error("usage: bun scripts/routing-data/refresh.ts <workdir> [outdir]")
  process.exit(2)
}
const work = resolve(workArg)
const out = resolve(
  outArg ?? join(dirname(fileURLToPath(import.meta.url)), "../../packages/core/src/routing/data"),
)
await mkdir(work, { recursive: true })
if ((await readdir(work)).length > 0) {
  console.error(`${work} is not empty: dumps of untrusted pages go in their own new directory`)
  process.exit(2)
}
await mkdir(join(work, "mp"))
const retrieved = new Date().toISOString().slice(0, 10)

const save = (name: string, text: string): Promise<number> => Bun.write(join(work, name), text)
const saveJson = (name: string, value: unknown): Promise<number> =>
  save(name, JSON.stringify(value, null, 1))

const costs: Array<MyPriorsCosts> = []
const inputs = await withBrowser(async (browser) => {
  // 1. AA's method (read by hand) and the index page (the cross-check).
  const method = await dump(browser, SOURCES.aaMethod, 4000)
  await save("aa-meth-coding.txt", method.text)
  const aaPage = await dump(browser, SOURCES.aaIndex, 5000)
  const aa = aaVariants(flightText(aaPage.html))
  await saveJson("aa.variants.json", aa)

  // 2. FrontierCode 2.0: every reasoning level is in the embedded payload.
  const cognitionPage = await dump(browser, SOURCES.cognition, 6000)
  const cognition = cognitionPayload(flightText(cognitionPage.html))
  await saveJson("cog-lb.payload.json", cognition)
  await save("cog-lb-all.txt", await cognitionAllLevels(browser, SOURCES.cognition))

  // 3. Terminal-Bench 4.1: the official leaderboard on the Harbor hub.
  const tbPage = await dump(browser, SOURCES.terminalBench, 8000)
  const terminalBench = terminalBenchEntries(flightText(tbPage.html))
  await saveJson("tb41.rows.json", terminalBench)

  // 4. SWE-Atlas-QnA: Scale's SWE Atlas v1.1 leaderboard, QnA tab.
  const scalePage = await dump(browser, SOURCES.scale, 8000)
  const scale = scaleVariants(flightText(scalePage.html))
  await saveJson("scale-atlas.variants.json", scale)

  // 5. MyPriors subscription cost per task, one page per model.
  for (const slug of MYPRIORS_SLUGS) {
    const url = `https://www.mypriors.com/models/${slug}?r=general&tab=effort`
    const page = await dump(browser, url, 5000)
    await save(`mp/mp-${slug}.txt`, page.text)
    costs.push(myPriorsCosts(slug, url, page.status, page.html, page.text))
  }
  await saveJson("mp/costs.json", costs)
  return { aa, cognition, terminalBench, scale, costs, retrieved }
})

// 6. Build the CSVs.
const built = buildCsv(inputs)
await mkdir(out, { recursive: true })
await Bun.write(join(out, "components.csv"), built.components)
await Bun.write(join(out, "index.csv"), built.index)
await Bun.write(join(out, "cost.csv"), built.cost)
await Bun.write(join(out, "joined.csv"), built.joined)
await saveJson("aa-target-rows.json", built.aaTargetRows)

console.log(`retrieved ${retrieved}; CSVs written to ${out}`)
console.log(
  `Terminal-Bench entries ${inputs.terminalBench.length} (compare with "N entries" under the table), AA variants ${inputs.aa.length}, MyPriors pages ${inputs.costs.length}`,
)
console.log(
  "Next: check the CSVs by hand and update docs/routing-evidence.md (docs/routing-data-refresh.md, step 8).",
)
