// Captures and measures a web page with the project's own Playwright. Import it by its absolute path
// from a script in the project; it is plain JavaScript, so Bun and Node both run it:
//
//   import { chromium } from "playwright"
//   import { capture } from "<the skill's folder>/scripts/capture.mjs"
//
//   // `site` is the folder of a static build or the address of a running server. Pass the browser
//   // of the project's own launch helper when it has one.
//   const browser = await chromium.launch()
//   const look = await capture({ browser, site: "out", folder: ".scratch/png" })
//   for (const width of [375, 768, 1440]) {
//     const page = await look.open("/", width, 900)
//     await look.measure(page, `home ${width}`)
//     await look.shot(page, `home-${width}`)
//   }
//   await look.sheet(["home-375", "home-768", "home-1440"], "home")
//   const page = await look.open("/", 1440, 900, { colorScheme: "dark" })
//   await look.step("move a task", async () => {
//     await look.drag(page, page.getByText("Write"), page.getByText("Noon")) // stops before the drop
//     await look.shot(page, "home-drag")
//     await page.mouse.up()
//   })
//   await look.done() // prints the findings and closes the browser
//
// `open` shows the page after its entry transition; `{ settle: 120 }` catches that halfway. That is the
// whole interface, so the code below needs no reading.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { extname, join, resolve } from "node:path"

/** A sheet stays within this size, since an image costs tokens by its area. */
const SHEET = { width: 1400, height: 1000 }
/** Narrower than this counts as a phone: it keeps its own size on a sheet and needs larger targets. */
const PHONE = 500

/** The files a static host tries for a path: the file, `<path>.html` and `<path>/index.html`. */
const candidates = (folder, path) => {
  const clean = decodeURIComponent(path).replace(/\/+$/, "")
  const file = resolve(join(folder, clean))
  if (file !== resolve(folder) && !file.startsWith(join(resolve(folder), "/"))) return []
  return extname(file) === "" ? [`${file}.html`, join(file, "index.html")] : [file]
}

/** The source of the project's axe-core, or undefined when it has none. */
const axeSource = async () => {
  const project = createRequire(join(process.cwd(), "package.json"))
  for (const from of [() => project, () => createRequire(project.resolve("@axe-core/playwright"))])
    try {
      return await readFile(from().resolve("axe-core"), "utf8")
    } catch {
      // Not installed there; the next place may have it.
    }
  return undefined
}

/**
 * Runs in the page and returns what a still image hides, one line per finding. Items of one kind
 * (the same tag and class) share a line, so a list of ten small checkboxes reads as one finding.
 */
const inspect = (phone) => {
  const root = document.documentElement
  const lines = []
  if (root.scrollWidth > root.clientWidth)
    lines.push(`the page scrolls sideways: ${root.scrollWidth} in ${root.clientWidth}`)
  // A phone page scrolls; a desktop view is meant to fit.
  const scrolls = root.scrollHeight > root.clientHeight
  if (scrolls && innerWidth >= 1024)
    lines.push(`the page is ${root.scrollHeight} high in a view of ${root.clientHeight}`)

  const kindOf = (element) => {
    const first = String(element.className?.baseVal ?? element.className).split(" ")[0]
    return `${element.tagName.toLowerCase()}${first === "" ? "" : `.${first}`}`
  }
  const wordsOf = (element) =>
    (element.getAttribute("aria-label") ?? element.textContent ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40)
  const kinds = new Map()
  const add = (problem, element) => {
    const key = `${problem}: ${kindOf(element)}`
    kinds.set(key, [...(kinds.get(key) ?? []), wordsOf(element)])
  }
  const seen = (element) =>
    element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    element.closest("[inert], [aria-hidden=true]") === null
  const least = phone ? 44 : 24
  const wide = new Map()
  const under = new Map()
  for (const element of document.body.querySelectorAll("*")) {
    const box = element.getBoundingClientRect()
    // A box of one pixel holds text for screen readers only.
    if (box.width <= 1 || box.height <= 1 || !seen(element)) continue
    const style = getComputedStyle(element)
    const over = element.scrollWidth - element.clientWidth
    // Up to three pixels are a border or a rounded size, which nobody sees.
    if (over > 3 && element.clientWidth > 0 && style.display !== "inline") {
      if (!["auto", "scroll"].includes(style.overflowX)) wide.set(element, over)
      else if (over < 40) add(`stray sideways scroll of ${over}`, element)
    }
    if (element.matches("button, a, input, select, [role=button]")) {
      if ((box.width < least || box.height < least) && style.display !== "inline")
        add(`target ${Math.round(box.width)}x${Math.round(box.height)}`, element)
    }
    if (element.matches("button, a, input, h1, h2, h3, li, [role=row]")) {
      // A wide heading's words sit at its start, so the middle alone would miss a cover there.
      for (const x of [box.x + Math.min(20, box.width / 2), box.x + box.width / 2]) {
        const top = document.elementFromPoint(x, box.y + box.height / 2)
        let cover = top
        while (cover && !["fixed", "absolute", "sticky"].includes(getComputedStyle(cover).position))
          cover = cover.parentElement
        if (!cover || cover.contains(element) || element.contains(top)) continue
        const area = cover.getBoundingClientRect()
        // Some covers are meant: a backdrop, an open menu, and a bar the page scrolls under.
        if (area.width * area.height >= innerWidth * innerHeight * 0.5) continue
        const menu = "[role=menu], [role=listbox], [role=dialog], [role=alertdialog]"
        if (cover.closest(menu) !== null || cover.querySelector(menu) !== null) continue
        const docked = area.top <= 0 || area.bottom >= innerHeight
        if (scrolls && docked && area.width >= innerWidth * 0.9) continue
        under.set(element, cover)
        break
      }
    }
    if (element.matches("section, aside, article, [role=region]") && box.height >= 280) {
      const ends = [...element.querySelectorAll("*")]
        .filter((child) => seen(child) && (child.childElementCount === 0 || child.matches("svg")))
        .map((child) => child.getBoundingClientRect().bottom)
      const empty = (box.bottom - Math.min(box.bottom, Math.max(box.top, ...ends))) / box.height
      if (empty > 0.4) add(`the lower ${Math.round(empty * 100)}% is empty`, element)
    }
  }
  // An overflow or a cover shows on every box around the one that has it, so only that one counts.
  const innermost = (found) =>
    [...found].filter(
      ([element]) =>
        ![...found.keys()].some((other) => other !== element && element.contains(other)),
    )
  const widest = innermost(wide).toSorted(([, a], [, b]) => b - a)
  for (const [element, over] of widest) {
    // Items of one kind overflow by different amounts, so the line names the worst of them.
    const worst = widest.find(([other]) => kindOf(other) === kindOf(element))?.[1] ?? over
    add(`wider than its box by ${worst}`, element)
  }
  for (const [element, cover] of innermost(under))
    add(`covered by ${kindOf(cover)} "${wordsOf(cover)}"`, element)
  for (const [problem, words] of kinds)
    lines.push(
      `${problem} "${words[0]}"${words.length === 1 ? "" : ` and ${words.length - 1} more`}`,
    )
  return lines
}

/** Runs in the page: takes each running animation that has an end to it, and counts them. */
const finishAnimations = () => {
  const ending = document
    .getAnimations()
    .filter(
      (one) =>
        one.playState === "running" && Number.isFinite(one.effect?.getComputedTiming().endTime),
    )
  for (const one of ending) one.finish()
  return ending.length
}

/** Shows the page after its entry at once, so a still never has it halfway and nobody waits. */
const finishEntry = async (page) => {
  // One animation can start another, so two quiet looks in a row end the wait.
  for (let look = 0, quiet = 0; quiet < 2 && look < 20; look++) {
    quiet = (await page.evaluate(finishAnimations)) === 0 ? quiet + 1 : 0
    await page.waitForTimeout(80)
  }
}

/** Opens a site for captures, as the example at the top shows. */
export const capture = async ({ browser, site, folder }) => {
  await mkdir(folder, { recursive: true })
  const served = /^https?:/.test(site)
  const base = served ? site.replace(/\/+$/, "") : "http://localhost"
  const axe = await axeSource()
  const found = new Map()
  /** Keeps one entry per finding, with the places that show it. */
  const add = (place, finding) => found.set(finding, (found.get(finding) ?? new Set()).add(place))
  if (axe === undefined) add("every page", "accessibility not scanned, since axe-core is missing")
  const image = (name) => join(folder, `${name}.png`)

  /**
   * Loads a path at a size with its entry finished, or `settle` milliseconds into it. The rest of
   * `options` are Playwright's context options (`reducedMotion`, `colorScheme`, ...).
   */
  const open = async (path, width, height, { settle, ...options } = {}) => {
    const context = await browser.newContext({ viewport: { width, height }, ...options })
    if (!served)
      await context.route(`${base}/**`, async (route) => {
        const { pathname } = new URL(route.request().url())
        for (const file of candidates(site, pathname))
          if (
            await stat(file)
              .then((entry) => entry.isFile())
              .catch(() => false)
          )
            return route.fulfill({ path: file })
        add(path, `404 ${pathname}`)
        return route.fulfill({ status: 404, body: "" })
      })
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    const at = `${path} at ${width}`
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        add(at, `console ${message.type()}: ${message.text().slice(0, 300)}`)
    })
    page.on("pageerror", (error) => add(at, error.message.slice(0, 300)))
    await page.goto(`${base}${path}`, { waitUntil: "load" })
    await page.evaluate(() => document.fonts.ready)
    await (settle === undefined ? finishEntry(page) : page.waitForTimeout(settle))
    return page
  }

  /** Adds what a still hides to the findings, with the accessibility scan. */
  const measure = async (page, label) => {
    const phone = page.viewportSize().width < PHONE
    const lines = await page.evaluate(inspect, phone)
    for (const line of lines.slice(0, 25)) add(label, line)
    if (axe === undefined) return
    await page.evaluate(axe)
    const { violations } = await page.evaluate(() =>
      globalThis.axe.run({ resultTypes: ["violations"] }),
    )
    for (const { id, impact, nodes } of violations)
      add(label, `axe ${impact} ${id}: ${nodes[0].target.join(" ").slice(0, 200)}`)
  }

  const shot = (page, name) => page.screenshot({ path: image(name) })

  /** Lays captures side by side on one image, wide ones at half size, within the sheet's size. */
  const sheet = async (names, out) => {
    const page = await browser.newPage({ viewport: SHEET })
    const images = await Promise.all(
      names.map(async (name) => `data:image/png;base64,${await readFile(image(name), "base64")}`),
    )
    await page.setContent(
      `<body style="margin:0;background:#777"><div style="display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;width:max-content;max-width:${SHEET.width}px">${images.map((src) => `<img src="${src}">`).join("")}</div>`,
    )
    const size = await page.evaluate(
      async ({ sheet: most, phone }) => {
        const all = [...document.images]
        await Promise.all(all.map((entry) => entry.decode()))
        const row = document.querySelector("div")
        // Shrink every capture together until the sheet fits.
        for (let scale = 1; ; scale *= 0.94) {
          for (const entry of all)
            entry.width = entry.naturalWidth * (entry.naturalWidth < phone ? 1 : 0.5) * scale
          const box = row.getBoundingClientRect()
          if ((box.height <= most.height && box.width <= most.width) || scale < 0.2)
            return { width: Math.ceil(box.width), height: Math.ceil(box.height) }
        }
      },
      { sheet: SHEET, phone: PHONE },
    )
    await writeFile(image(out), await page.screenshot({ clip: { x: 0, y: 0, ...size } }))
    await page.close()
  }

  /** Drags from one locator to another and stops before the drop: `page.mouse.up()` lets go. */
  const drag = async (page, from, to) => {
    const [start, end] = [await from.boundingBox(), await to.boundingBox()]
    if (start === null || end === null) throw new Error("the drag's start or end is not visible")
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 14 })
    await page.waitForTimeout(80)
  }

  /** Runs one step of a check; a failure becomes a finding, and the steps after it still run. */
  const step = (label, run) =>
    run().catch((error) => add(label, error.message.split("\n").slice(0, 3).join(" ")))

  /** Prints every finding once and closes the browser. */
  const done = async () => {
    await browser.close()
    const lines = [...found].map(([finding, places]) => `${[...places].join(", ")}: ${finding}`)
    console.log(lines.length === 0 ? "nothing found" : lines.join("\n"))
  }

  return { open, measure, shot, sheet, drag, step, done }
}
