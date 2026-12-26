import { describe, expect, test } from "bun:test"

import { CHANNEL, isFromFrame } from "../src/frame/protocol.ts"
import { LIVE_HOST, LIVE_PATH, serveLive } from "../src/server/live.ts"

const PUBLIC = "https://designbench.test"
const MESSAGE = JSON.stringify({ topic: "scores", op: "put", id: "forged" })

/**
 * A request as the Durable Object hands it to the app: Nitro puts the object's state on it as the
 * Cloudflare context. The state holds one open page, whose received messages the test reads.
 */
const insideObject = (url: string, init: RequestInit) => {
  const sent: Array<string> = []
  const request = new Request(url, init)
  Object.assign(request, {
    runtime: {
      cloudflare: {
        context: { getWebSockets: () => [{ send: (data: string) => sent.push(data) }] },
      },
    },
  })
  return { request, sent }
}

describe("the live broadcast", () => {
  test("a public POST that says Upgrade: websocket answers 404 and broadcasts nothing", async () => {
    // Nitro forwards any request with this header to the Durable Object, whatever its method.
    for (const upgrade of ["websocket", "WebSocket", "h2c"]) {
      const { request, sent } = insideObject(`${PUBLIC}${LIVE_PATH}`, {
        method: "POST",
        headers: { upgrade, origin: PUBLIC, "content-type": "application/json" },
        body: MESSAGE,
      })
      const response = await serveLive(request)
      expect(response.status).toBe(404)
      expect(sent).toEqual([])
    }
  })

  test("the same POST to the internal host with an Upgrade header is refused too", async () => {
    const { request, sent } = insideObject(`https://${LIVE_HOST}${LIVE_PATH}`, {
      method: "POST",
      headers: { upgrade: "websocket" },
      body: MESSAGE,
    })
    expect((await serveLive(request)).status).toBe(404)
    expect(sent).toEqual([])
  })

  test("a POST to the public host inside the object, without Upgrade, broadcasts nothing", async () => {
    const { request, sent } = insideObject(`${PUBLIC}${LIVE_PATH}`, {
      method: "POST",
      body: MESSAGE,
    })
    expect((await serveLive(request)).status).toBe(404)
    expect(sent).toEqual([])
  })

  test("the Worker's internal call broadcasts to every open page", async () => {
    const { request, sent } = insideObject(`https://${LIVE_HOST}${LIVE_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: MESSAGE,
    })
    const response = await serveLive(request)
    expect(response.status).toBe(204)
    expect(sent).toEqual([MESSAGE])
  })

  test("outside the object the internal path is an unknown route", async () => {
    const response = await serveLive(
      new Request(`https://${LIVE_HOST}${LIVE_PATH}`, { method: "POST", body: MESSAGE }),
    )
    expect(response.status).toBe(404)
  })
})

describe("live upgrades", () => {
  const upgrade = (origin: string | undefined) =>
    serveLive(
      new Request(`${PUBLIC}${LIVE_PATH}`, {
        headers: { upgrade: "websocket", ...(origin === undefined ? {} : { origin }) },
      }),
    )

  test("a page of this site gets the WebSocket hooks", async () => {
    const response = await upgrade(PUBLIC)
    expect(response.status).toBe(426)
    expect((response as Response & { crossws?: unknown }).crossws).toBeDefined()
  })

  test("another origin, or none, is refused before any socket opens", async () => {
    for (const origin of ["https://evil.example", "http://designbench.test", undefined]) {
      const response = await upgrade(origin)
      expect(response.status).toBe(403)
      expect((response as Response & { crossws?: unknown }).crossws).toBeUndefined()
    }
  })
})

describe("messages from the design", () => {
  const pick = {
    kind: "component",
    element: 'Button "Start"',
    selector: "main > button",
    pattern: "button",
    region: { x: 1, y: 2, width: 30, height: 40 },
    anchor: { x: 10, y: 20 },
  }
  const message = (value: unknown) => ({ channel: CHANNEL, type: "pick", pick: value })

  test("a well-formed pick, ready and escape are accepted", () => {
    expect(isFromFrame(message(pick))).toBe(true)
    expect(
      isFromFrame(message({ kind: "page", element: "Whole page", anchor: { x: 0, y: 0 } })),
    ).toBe(true)
    expect(isFromFrame({ channel: CHANNEL, type: "ready" })).toBe(true)
    expect(isFromFrame({ channel: CHANNEL, type: "escape" })).toBe(true)
  })

  test("a malformed pick is dropped", () => {
    const { anchor: _anchor, ...anchorless } = pick
    for (const bad of [
      undefined,
      null,
      "pick",
      [],
      anchorless,
      { ...pick, kind: "everything" },
      { ...pick, element: 42 },
      { ...pick, element: "x".repeat(5000) },
      { ...pick, selector: { toString: "main" } },
      { ...pick, pattern: 7 },
      { ...pick, region: "0,0,10,10" },
      { ...pick, region: { x: 0, y: 0, width: -5, height: 10 } },
      { ...pick, region: { x: 0, y: 0, width: Number.NaN, height: 10 } },
      { ...pick, anchor: { x: "10", y: 20 } },
      { ...pick, anchor: null },
    ])
      expect(isFromFrame(message(bad))).toBe(false)
    expect(isFromFrame({ channel: "other", type: "ready" })).toBe(false)
    expect(isFromFrame({ channel: CHANNEL, type: "marks" })).toBe(false)
  })
})
