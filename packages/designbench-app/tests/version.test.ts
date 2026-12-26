import { afterEach, beforeEach, describe, expect, test } from "bun:test"

import { keepCurrent } from "../src/lib/version.ts"

type Navigate = (event: { toLocation: { href: string }; pathChanged: boolean }) => void

/** A page as the version check sees it: what is published, what is on screen and what it did. */
const page = {
  published: "a",
  path: "/rounds",
  hidden: false,
  dialog: false,
  did: [] as Array<string>,
  visible: () => {},
  navigate: (() => {}) as Navigate,
}
const saved = { fetch: globalThis.fetch }

beforeEach(() => {
  Object.assign(page, { published: "a", path: "/rounds", hidden: false, dialog: false, did: [] })
  Object.assign(globalThis, {
    fetch: async () => Response.json({ id: page.published }),
    location: {
      get pathname() {
        return page.path
      },
      reload: () => page.did.push("reload"),
      assign: (href: string) => page.did.push(`open ${href}`),
    },
    document: {
      get hidden() {
        return page.hidden
      },
      activeElement: null,
      querySelector: () => (page.dialog ? {} : null),
      addEventListener: (_: string, listener: () => void) => {
        page.visible = listener
      },
      removeEventListener: () => {},
    },
  })
})
afterEach(() => {
  globalThis.fetch = saved.fetch
  Reflect.deleteProperty(globalThis, "location")
  Reflect.deleteProperty(globalThis, "document")
})

/** Opens the page, publishes `next` and brings the visitor back to the tab. */
const comeBackAfter = async (next: string) => {
  const stop = keepCurrent({
    subscribe: (_: string, listener: Navigate) => {
      page.navigate = listener
      return () => {}
    },
  } as never)
  await Bun.sleep(5)
  page.published = next
  page.visible()
  await Bun.sleep(5)
  return stop
}

describe("an open page follows what is published", () => {
  test("coming back to it after a new build reloads it", async () => {
    const stop = await comeBackAfter("b")
    expect(page.did).toEqual(["reload"])
    stop()
  })

  test("coming back to it with nothing new leaves it alone", async () => {
    const stop = await comeBackAfter("a")
    page.navigate({ toLocation: { href: "/compare" }, pathChanged: true })
    expect(page.did).toEqual([])
    stop()
  })

  test("an evaluation in progress is not interrupted, and the next page opens afresh", async () => {
    page.path = "/evaluate/2026-12-web-1"
    const stop = await comeBackAfter("b")
    expect(page.did).toEqual([])
    page.navigate({ toLocation: { href: "/rounds" }, pathChanged: true })
    expect(page.did).toEqual(["open /rounds"])
    stop()
  })

  test("an open window is not interrupted", async () => {
    page.dialog = true
    const stop = await comeBackAfter("b")
    expect(page.did).toEqual([])
    stop()
  })
})
