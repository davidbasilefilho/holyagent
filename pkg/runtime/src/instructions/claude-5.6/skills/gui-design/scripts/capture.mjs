// Captures and measures a web page with the project's own Playwright. Import it by its absolute path
// from a script in the project; it is plain JavaScript, so Bun and Node both run it. The gui-design
// skill holds the example and the whole interface, so nothing here needs reading to use it.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { extname, join, resolve } from "node:path"

/** A sheet stays within this size, since an image costs tokens by its area. */
const SHEET = { width: 1200, height: 840 }
/** Narrower than this counts as a phone: it keeps its own size on a sheet and needs larger targets. */
const PHONE = 500
/** The sizes a page is read at, on the first sheet of `cover`. */
const SIZES = [
  ["375", 375, 812],
  ["768", 768, 1024],
  ["1280", 1280, 800],
]

/** Today at a time of day, so a view that follows the clock is seen late and at night too. */
const todayAt = (hours, minutes) => new Date(new Date().setHours(hours, minutes, 0, 0))

/** What else can break a page: `[name, width, height, options]`, on the second sheet of `cover`. */
const conditions = () => [
  ["560", 560, 800],
  ["1024", 1024, 768],
  ["1440", 1440, 900],
  ["1920", 1920, 1080],
  ["entry", 1280, 800, { settle: 120 }],
  ["dark", 1280, 800, { colorScheme: "dark" }],
  ["reduced motion", 1280, 800, { reducedMotion: "reduce" }],
  ["large text", 1280, 800, { largeText: true }],
  ["night", 1280, 800, { time: todayAt(2, 10) }],
  ["late", 1280, 800, { time: todayAt(23, 50) }],
  ["large text 375", 375, 812, { largeText: true }],
]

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
  const side = (style, name) =>
    parseFloat(style[`border${name}Width`]) > 0 &&
    style[`border${name}Color`] !== "rgba(0, 0, 0, 0)"
  // With less motion asked for, a control that changes at once is right.
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches
  /** The space between a button's side and the words nearest to it, or Infinity where they pass it. */
  const labelRoom = (element, box) => {
    const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    let room = Infinity
    while (words.nextNode()) {
      range.selectNodeContents(words.currentNode)
      const { left, right, width } = range.getBoundingClientRect()
      const holder = words.currentNode.parentElement.getBoundingClientRect()
      // Words in a box of one pixel are for screen readers only.
      if (width === 0 || holder.width <= 1) continue
      const nearest = Math.min(left - box.left, box.right - right)
      if (nearest >= 0) room = Math.min(room, nearest)
    }
    return room
  }
  /** Whether an element draws a box of its own on the page: a fill, a frame or a shadow. */
  const boxed = (element, box, style) => {
    if (box.width < 160 || box.height < 40 || (box.left <= 0 && box.right >= innerWidth))
      return false
    if (!["static", "relative"].includes(style.position)) return false
    const own = "input, select, textarea, td, th, svg, svg *, img, video, canvas"
    if (element.closest(`${own}, [role=menu], [role=listbox], dialog, [role=dialog]`)) return false
    // A button is a control, and a tall one that holds several parts is a card that acts.
    const acts = element.closest("button, a, [role=button]")
    const card = acts === element && box.height >= 56 && element.childElementCount > 1
    if (acts !== null && !card) return false
    if (style.boxShadow !== "none") return true
    if (["Top", "Right", "Bottom", "Left"].every((name) => side(style, name))) return true
    const clear = "rgba(0, 0, 0, 0)"
    if (style.backgroundColor === clear) return false
    let under = element.parentElement
    while (under && getComputedStyle(under).backgroundColor === clear) under = under.parentElement
    const ground = under === null ? "rgb(255, 255, 255)" : getComputedStyle(under).backgroundColor
    return ground !== style.backgroundColor
  }
  const boxes = []
  const content = []
  const least = phone ? 44 : 24
  const wide = new Map()
  const under = new Map()
  for (const element of document.body.querySelectorAll("*")) {
    const box = element.getBoundingClientRect()
    // A box of one pixel holds text for screen readers only.
    if (box.width <= 1 || box.height <= 1 || !seen(element)) continue
    const style = getComputedStyle(element)
    if (boxed(element, box, style)) boxes.push(element)
    // What a person reads or uses: the words, the controls and the pictures.
    const words = [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim())
    if (words || element.matches("input, select, textarea, button, img, video, canvas, svg"))
      content.push([box.top, box.bottom])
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
    if (words && parseInt(style.fontWeight, 10) < 400 && parseFloat(style.fontSize) < 40)
      add(`thin text, weight ${style.fontWeight}`, element)
    if (element.matches("input, select, textarea")) {
      const bare = style.backgroundColor === "rgba(0, 0, 0, 0)" && style.boxShadow === "none"
      if (bare && side(style, "Bottom") && !side(style, "Top") && !side(style, "Left"))
        add("field with only a line under it", element)
    }
    if (element.matches("button, [role=button]")) {
      const framed = style.backgroundColor !== "rgba(0, 0, 0, 0)" || side(style, "Left")
      // A tall button is a card that acts, and a label past the edge is found as wider than its box.
      if (framed && box.height < 56 && labelRoom(element, box) < 12)
        add("label under 12 px from the side of its button", element)
      if (!still && style.transitionDuration.split(", ").every((time) => parseFloat(time) === 0))
        add("no transition between its states", element)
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
      if (empty > 0.4) add(`about the lower ${Math.round(empty * 10) * 10}% is empty`, element)
    }
  }
  // A page that fits its view and leaves a wide band of it bare looks unfinished.
  if (!scrolls) {
    let band = [0, 0]
    let end = 0
    for (const [top, bottom] of [...content.toSorted(([a], [b]) => a - b), [innerHeight]]) {
      if (top - end > band[1] - band[0]) band = [end, top]
      end = Math.max(end, bottom ?? end)
    }
    const share = (band[1] - band[0]) / innerHeight
    if (share > 0.4) lines.push(`${Math.round(share * 10) * 10}% of the view's height is bare`)
  }
  if (boxes.length > 0) {
    const inside = boxes.filter((box) =>
      boxes.some((other) => other !== box && other.contains(box)),
    )
    const nested = inside.length === 0 ? "" : `, ${inside.length} of them inside another`
    const names = [...new Set(boxes.map(kindOf))].slice(0, 4).join(", ")
    const noun = boxes.length === 1 ? "box holds" : "boxes hold"
    lines.push(`${boxes.length} ${noun} the content${nested}: ${names}`)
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
    add(`wider than its box by ${worst < 20 ? worst : Math.round(worst / 10) * 10}`, element)
  }
  for (const [element, cover] of innermost(under))
    add(`covered by ${kindOf(cover)} "${wordsOf(cover)}"`, element)
  for (const [problem, words] of kinds)
    lines.push(
      `${problem} "${words[0]}"${words.length === 1 ? "" : ` and ${words.length - 1} more`}`,
    )
  return lines
}

/**
 * Runs in the page: the items with actions of their own that open no context menu, by name. It
 * sends the event of a secondary press, which a page that has a menu for the item takes over.
 */
const withoutMenu = () =>
  [...document.querySelectorAll("li, article, tr, [role=row], [role=listitem], [role=option]")]
    .filter((item) => item.checkVisibility() && item.querySelector("button, [role=button]"))
    // A list around other items is no item, and a navigation bar has no actions of its own.
    .filter((item) => !item.querySelector("li, article, tr") && !item.closest("nav, [role=menu]"))
    // Its main control may be what carries the menu, so the press goes to that and rises from there.
    .filter((item) => {
      const target = item.querySelector("button, [role=button]")
      const { x, y } = target.getBoundingClientRect()
      const at = { clientX: x + 4, clientY: y + 4, button: 2 }
      return target.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...at }),
      )
    })
    .map((item) => item.textContent.trim().replace(/\s+/g, " ").slice(0, 40))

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

/** Runs in the page: how many animations still move it, for a visitor who asked for none. */
const movingAnimations = () =>
  document
    .getAnimations()
    .filter((one) => one.playState === "running" && one.effect?.getComputedTiming().duration > 50)
    .length

/** Runs in the page: its words, and the colors and text sizes it shows them in. */
const appearance = () => ({
  words: document.body.innerText,
  style: [...document.body.querySelectorAll("*")]
    .map((element) => {
      const { color, backgroundColor, fontSize } = getComputedStyle(element)
      return `${color} ${backgroundColor} ${fontSize}`
    })
    .join(),
})

/** Shows the page after its entry at once, so a still never has it halfway and nobody waits. */
const finishEntry = async (page) => {
  // One animation can start another, so two quiet looks in a row end the wait.
  for (let look = 0, quiet = 0; quiet < 2 && look < 20; look++) {
    quiet = (await page.evaluate(finishAnimations)) === 0 ? quiet + 1 : 0
    await page.waitForTimeout(80)
  }
}

/** Opens a site for captures, as the example in the web reference of the gui-design skill shows. */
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
  /** The sheets `cover` wrote, with what each shows in order. */
  const sheets = []

  /**
   * Loads a path at a size with its entry finished, or `settle` milliseconds into it, at a `time`
   * of its own or with `largeText`. The rest of `options` are Playwright's context options
   * (`reducedMotion`, `colorScheme`, ...). A phone has a touch screen.
   */
  const open = async (path, width, height, { settle, time, largeText, ...options } = {}) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < PHONE,
      ...options,
    })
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
    if (time !== undefined) await page.clock.setFixedTime(time)
    await page.goto(`${base}${path}`, { waitUntil: "load" })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    if (options.reducedMotion === "reduce") {
      const moving = await page.evaluate(movingAnimations)
      if (moving > 0) add(at, `animations that run although less motion is asked for: ${moving}`)
    }
    if (largeText)
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%"))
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

  /**
   * Takes a page at every size and condition it is judged by, measures each one and lays them on
   * two sheets, `<name>` and `<name>-more`. A condition that changes nothing is left out.
   */
  const cover = async (path, name) => {
    const take = async ([label, width, height, options]) => {
      const page = await open(path, width, height, options)
      const { words, style } = await page.evaluate(appearance)
      if (label !== "entry") await measure(page, `${name} ${label}`)
      await shot(page, `${name}-${label}`)
      // Last, since it opens the menus that are there.
      const bare = label === "1280" ? await page.evaluate(withoutMenu) : []
      if (bare.length > 0)
        add(
          `${name} ${label}`,
          `no context menu on ${bare.length} items with actions: "${bare[0]}"`,
        )
      await page.context().close()
      return { label, words, style }
    }
    /** Four pages at once, since a browser with many of them open slows every one down. */
    const takeAll = async (list) => {
      const taken = []
      for (let at = 0; at < list.length; at += 4)
        taken.push(...(await Promise.all(list.slice(at, at + 4).map(take))))
      return taken
    }
    const main = await takeAll(SIZES)
    const [phone, , desktop] = main
    const more = (await takeAll(conditions())).filter(({ label, words, style }) => {
      if (["night", "late"].includes(label)) return words !== desktop.words
      if (["dark", "large text"].includes(label)) return style !== desktop.style
      return label !== "large text 375" || style !== phone.style
    })
    for (const [out, taken] of [
      [name, main],
      [`${name}-more`, more],
    ]) {
      const labels = taken.map(({ label }) => label)
      await sheet(
        labels.map((label) => `${name}-${label}`),
        out,
      )
      sheets.push(`${image(out)} shows ${labels.join(", ")}`)
    }
  }

  /**
   * Drags from one locator to another, by finger where the page has a touch screen, and stops
   * before the drop. Returns the drop. The end is looked up once the drag has begun, since a page
   * can bring it into view only then.
   */
  const drag = async (page, from, to) => {
    const middle = async (locator, which) => {
      const box = await locator.boundingBox()
      if (box === null) throw new Error(`the drag's ${which} is not visible`)
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const touch = await page.evaluate(() => navigator.maxTouchPoints > 0)
    const start = await middle(from, "start")
    const fingers = touch ? await page.context().newCDPSession(page) : undefined
    const send = (type, touchPoints) =>
      fingers.send("Input.dispatchTouchEvent", { type, touchPoints })
    if (touch) {
      await send("touchStart", [start])
      // A list that also scrolls lifts its item only after the finger has rested.
      await page.waitForTimeout(450)
    } else {
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
    }
    const move = ({ x, y }) =>
      touch ? send("touchMove", [{ x, y }]) : page.mouse.move(x, y, { steps: 2 })
    await move({ x: start.x + 8, y: start.y + 8 })
    await page.waitForTimeout(80)
    const end = await middle(to, "end")
    for (let step = 1; step <= 12; step++) {
      const part = step / 12
      await move({ x: start.x + (end.x - start.x) * part, y: start.y + (end.y - start.y) * part })
      await page.waitForTimeout(16)
    }
    await page.waitForTimeout(80)
    return async () => {
      await (touch ? send("touchEnd", []) : page.mouse.up())
      await finishEntry(page)
    }
  }

  /** Runs one step of a check; a failure becomes a finding, and the steps after it still run. */
  const step = (label, run) =>
    run().catch((error) => add(label, error.message.split("\n").slice(0, 3).join(" ")))

  /** Prints every finding once, then the sheets of `cover`, and closes the browser. */
  const done = async () => {
    await browser.close()
    const lines = [...found].map(([finding, places]) => {
      const [some, rest] = [[...places].slice(0, 4).join(", "), places.size - 4]
      return `${some}${rest > 0 ? ` and ${rest} more` : ""}: ${finding}`
    })
    console.log([...(lines.length === 0 ? ["nothing found"] : lines), ...sheets].join("\n"))
  }

  return { open, cover, measure, shot, sheet, drag, step, done }
}
