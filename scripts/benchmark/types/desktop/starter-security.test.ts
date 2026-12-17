import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { BENCHMARK_DIRECTORY } from "../../assets.ts"

const { isOwnPage } = (await import(
  join(BENCHMARK_DIRECTORY, "starters", "desktop", "src", "main", "security.ts")
)) as { isOwnPage: (frameUrl: string | undefined, pageUrl: string) => boolean }

const PAGE = "file:///work/app/dist/renderer/index.html"

describe("the desktop starter's check of who sends an IPC message", () => {
  test("accepts the app's own page with its query or fragment, and no other frame", () => {
    expect(isOwnPage(`${PAGE}?vision=3`, PAGE)).toBe(true)
    expect(isOwnPage(`${PAGE}#top`, PAGE)).toBe(true)
    expect(isOwnPage("file:///work/app/dist/renderer/other.html", PAGE)).toBe(false)
    expect(isOwnPage("https://example.com/dist/renderer/index.html", PAGE)).toBe(false)
    expect(isOwnPage("about:blank", PAGE)).toBe(false)
    expect(isOwnPage("not a url", PAGE)).toBe(false)
    expect(isOwnPage(undefined, PAGE)).toBe(false)
  })
})
