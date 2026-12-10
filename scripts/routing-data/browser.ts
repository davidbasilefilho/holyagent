import { createRequire } from "node:module"
import { delimiter } from "node:path"
import { pathToFileURL } from "node:url"

import { $ } from "bun"

/**
 * The part of Playwright's API the refresh uses. Playwright is resolved from the environment at run
 * time and is not a dependency of the repository, so these shapes stand in for its types.
 */
export interface Page {
  goto(
    url: string,
    options: { waitUntil: "load"; timeout: number },
  ): Promise<{ status(): number } | null>
  waitForTimeout(ms: number): Promise<void>
  evaluate(expression: string): Promise<string>
  content(): Promise<string>
  on(
    event: "response",
    handler: (response: { url(): string; headers(): Record<string, string> }) => void,
  ): void
  locator(selector: string): { first(): { click(): Promise<void> } }
}

interface Browser {
  newPage(options?: { userAgent?: string }): Promise<Page>
  close(): Promise<void>
}

interface Playwright {
  readonly chromium: { launch(): Promise<Browser> }
}

/** A browser user agent: the sources answer a bot check to the default headless one. */
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"

/**
 * Loads Playwright from the environment: the `PLAYWRIGHT_MODULE` path if set, else a `playwright`
 * package found from the working directory, `NODE_PATH` or the global npm root. Throws a message
 * that says how to provide it when none is found.
 */
export const loadPlaywright = async (): Promise<Playwright> => {
  const roots = [process.cwd(), ...(process.env.NODE_PATH ?? "").split(delimiter).filter(Boolean)]
  const global = (await $`npm root -g`.nothrow().quiet().text()).trim()
  if (global !== "") roots.push(global)
  const require = createRequire(import.meta.url)
  let path = process.env.PLAYWRIGHT_MODULE
  if (path === undefined) {
    try {
      path = require.resolve("playwright", { paths: roots })
    } catch {
      throw new Error(
        "Playwright is not installed here. Install it outside the repository (for example `npm install -g playwright && npx playwright install chromium`) or set PLAYWRIGHT_MODULE to its index.js.",
      )
    }
  }
  const module = (await import(pathToFileURL(path).href)) as Playwright & { default?: Playwright }
  return module.chromium === undefined && module.default !== undefined ? module.default : module
}

/** Runs `use` with a launched headless Chromium and closes it afterwards. */
export const withBrowser = async <T>(use: (browser: Browser) => Promise<T>): Promise<T> => {
  const browser = await (await loadPlaywright()).chromium.launch()
  try {
    return await use(browser)
  } finally {
    await browser.close()
  }
}

/** What a rendered page held: its HTTP status, visible text and DOM (which carries the flight data). */
export interface Dump {
  readonly status: number | null
  readonly text: string
  readonly html: string
  readonly jsonUrls: ReadonlyArray<string>
}

/** Opens `url`, waits `waitMs` for the client to render, and returns what the page holds. */
export const dump = (browser: Browser, url: string, waitMs: number): Promise<Dump> =>
  browser.newPage({ userAgent: USER_AGENT }).then(async (page) => {
    const jsonUrls: Array<string> = []
    page.on("response", (response) => {
      if ((response.headers()["content-type"] ?? "").includes("json")) jsonUrls.push(response.url())
    })
    let status: number | null = null
    try {
      status = (await page.goto(url, { waitUntil: "load", timeout: 120000 }))?.status() ?? null
    } catch (error) {
      console.error("goto error", error instanceof Error ? error.message : error)
    }
    await page.waitForTimeout(waitMs)
    const text = await page.evaluate("document.body ? document.body.innerText : ''")
    return { status, text, html: await page.content(), jsonUrls }
  })

/**
 * Opens Cognition's leaderboard and switches to "All reasoning levels", returning the visible table
 * text, to check the embedded payload by eye.
 */
export const cognitionAllLevels = async (browser: Browser, url: string): Promise<string> => {
  const page = await browser.newPage()
  await page.goto(url, { waitUntil: "load", timeout: 120000 })
  await page.waitForTimeout(5000)
  await page.locator("text=All reasoning levels >> visible=true").first().click()
  await page.waitForTimeout(2000)
  return page.evaluate("document.body.innerText")
}

/** Opens `url` with every `<details>` expanded and returns its visible text (the methodology pages). */
export const expandedText = async (browser: Browser, url: string): Promise<string> => {
  const page = await browser.newPage()
  await page.goto(url, { waitUntil: "load", timeout: 120000 })
  await page.waitForTimeout(5000)
  await page.evaluate("document.querySelectorAll('details').forEach(d => d.open = true), ''")
  await page.waitForTimeout(1000)
  return page.evaluate("document.body.innerText")
}
