/**
 * The Cloudflare Worker that serves published benchmark rounds. Run pages, captures, videos and the
 * built sites come from R2, the round index from D1, and nothing writes: only GET and HEAD are
 * answered. It runs on the edge, so it imports only the pure modules and declares the few binding
 * types it uses instead of depending on the Workers type package.
 */

import {
  renderCompare,
  renderHome,
  renderNotFound,
  renderRound,
  SELECT_ROUND_RUNS,
  SELECT_ROUNDS,
  SELECT_RUNS,
  summarizeRounds,
  toRoundRow,
  toRunRow,
} from "../results.ts"

/** The part of an R2 object the Worker reads. */
export interface R2ObjectLike {
  readonly body: ReadableStream
  readonly size: number
}

/** The part of an R2 bucket binding the Worker uses. */
export interface R2BucketLike {
  get(key: string): Promise<R2ObjectLike | null>
}

/** The part of a D1 prepared statement the Worker uses. */
export interface D1StatementLike {
  bind(...values: ReadonlyArray<string | number | null>): D1StatementLike
  all(): Promise<{ readonly results: ReadonlyArray<Readonly<Record<string, unknown>>> }>
}

/** The part of a D1 database binding the Worker uses. */
export interface D1DatabaseLike {
  prepare(sql: string): D1StatementLike
}

/** The bindings the published Worker is given: the bucket and the index. */
export interface WorkerEnv {
  readonly BUCKET: R2BucketLike
  readonly DB: D1DatabaseLike
}

/** The name of the R2 binding publish creates. */
export const BUCKET_BINDING = "BUCKET"

/** The name of the D1 binding publish creates. */
export const DATABASE_BINDING = "DB"

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  map: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  ico: "image/x-icon",
  webm: "video/webm",
  mp4: "video/mp4",
  woff: "font/woff",
  woff2: "font/woff2",
}

/**
 * The content type of a stored file by its extension. A built site's `.txt` files are the router
 * payloads of a static export, which the client reads as `text/x-component`.
 */
export const contentTypeFor = (name: string, site = false) => {
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : ""
  if (site && extension === "txt") return "text/x-component"
  return CONTENT_TYPES[extension] ?? "application/octet-stream"
}

/** The R2 key of a run's page. */
export const pageKey = (round: string, runId: string) => `pages/${round}/${runId}.html`

/** The R2 key of a file of a run: a screenshot or the video, under `captures/`. */
export const captureKey = (round: string, runId: string, name: string) =>
  `files/${round}/${runId}/captures/${name}`

/** The R2 key of a round's judge report. */
export const judgeKey = (round: string) => `files/${round}/judge/report.md`

/** The R2 key of a file of a run's built site; `path` is relative to the site's root. */
export const siteKey = (round: string, runId: string, path: string) =>
  `sites/${round}/${runId}/${path}`

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const SITE_SEGMENT = /^[A-Za-z0-9_@~+=][A-Za-z0-9_@~+=.-]*$/
const SITE_COOKIE =
  /(?:^|;\s*)site=([A-Za-z0-9][A-Za-z0-9._-]*)~([A-Za-z0-9][A-Za-z0-9._-]*)(?:;|$)/

const BASE_HEADERS = { "x-content-type-options": "nosniff" } as const

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: {
      ...BASE_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
    },
  })

const notFound = (message = "Nothing is published at this address.") =>
  html(renderNotFound(message), 404)

const segmentsOf = (pathname: string) => {
  try {
    return pathname
      .split("/")
      .slice(1)
      .map((part) => decodeURIComponent(part))
  } catch {
    return undefined
  }
}

const stored = async (
  env: WorkerEnv,
  key: string,
  type: string,
  extra: Readonly<Record<string, string>> = {},
) => {
  const object = await env.BUCKET.get(key)
  if (object === null) return undefined
  return new Response(object.body, {
    headers: {
      ...BASE_HEADERS,
      "content-type": type,
      "content-length": String(object.size),
      "cache-control": "public, max-age=300",
      ...extra,
    },
  })
}

const rounds = async (env: WorkerEnv) =>
  summarizeRounds(
    (await env.DB.prepare(SELECT_ROUNDS).all()).results.map(toRoundRow),
    (await env.DB.prepare(SELECT_RUNS).all()).results.map(toRunRow),
  )

const site = async (
  env: WorkerEnv,
  round: string,
  runId: string,
  rest: ReadonlyArray<string>,
  directory: boolean,
) => {
  const path = rest.join("/")
  const last = rest.at(-1) ?? ""
  const candidates =
    rest.length === 0 || directory
      ? [`${path}${path === "" ? "" : "/"}index.html`]
      : last.includes(".")
        ? [path]
        : [path, `${path}.html`, `${path}/index.html`]
  for (const candidate of candidates) {
    const key = siteKey(round, runId, candidate)
    const response = await stored(env, key, contentTypeFor(candidate, true))
    if (response !== undefined) return response
  }
  return undefined
}

const withSiteCookie = (response: Response, round: string, runId: string) => {
  response.headers.append(
    "set-cookie",
    `site=${round}~${runId}; Path=/; Max-Age=3600; SameSite=Lax; Secure; HttpOnly`,
  )
  return response
}

/**
 * Answers one request. `/` lists the rounds, `/compare` follows them over HolyAgent versions,
 * `/rounds/<round>` shows a round and `/rounds/<round>/<run>` a run's page, `/files/...` serves a
 * run's captures and a round's judge report, and `/sites/<round>/<run>/` serves a run's built site.
 * A built site links to its own files by absolute paths, so opening one sets a cookie that makes
 * the paths no other route owns resolve inside that site. Any method but GET and HEAD gets 405.
 */
export const handle = async (request: Request, env: WorkerEnv): Promise<Response> => {
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response("method not allowed", {
      status: 405,
      headers: { ...BASE_HEADERS, allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" },
    })
  const url = new URL(request.url)
  const segments = segmentsOf(url.pathname)
  if (segments === undefined) return notFound()
  const [root, round, runId, folder, ...rest] = segments
  const directory = url.pathname.endsWith("/")

  if (url.pathname === "/") return html(renderHome(await rounds(env)))
  if (url.pathname === "/compare")
    return html(
      renderCompare(await rounds(env), { includeInvalid: url.searchParams.get("invalid") === "1" }),
    )

  if (root === "rounds" && round !== undefined && SAFE_SEGMENT.test(round)) {
    if (runId === undefined || (runId === "" && segments.length === 3)) {
      const summary = (await rounds(env)).find((entry) => entry.round.round === round)
      if (summary === undefined) return notFound(`Round ${round} is not published.`)
      const runs = (await env.DB.prepare(SELECT_ROUND_RUNS).bind(round).all()).results.map(toRunRow)
      return html(renderRound(summary, runs))
    }
    if (segments.length === 3 && SAFE_SEGMENT.test(runId)) {
      const response = await stored(env, pageKey(round, runId), contentTypeFor("page.html"), {
        "cache-control": "no-cache",
      })
      return response ?? notFound(`Run ${round}/${runId} is not published.`)
    }
  }

  if (root === "files" && round !== undefined && SAFE_SEGMENT.test(round)) {
    if (segments.length === 4 && runId === "judge" && folder === "report.md") {
      const response = await stored(env, judgeKey(round), contentTypeFor("report.md"))
      return response ?? notFound()
    }
    if (
      segments.length === 5 &&
      runId !== undefined &&
      SAFE_SEGMENT.test(runId) &&
      folder === "captures" &&
      rest.length === 1 &&
      SAFE_SEGMENT.test(rest[0] ?? "")
    ) {
      const name = rest[0] ?? ""
      const response = await stored(env, captureKey(round, runId, name), contentTypeFor(name))
      return response ?? notFound()
    }
  }

  if (
    root === "sites" &&
    round !== undefined &&
    runId !== undefined &&
    SAFE_SEGMENT.test(round) &&
    SAFE_SEGMENT.test(runId)
  ) {
    const inside = [folder, ...rest].filter(
      (part): part is string => part !== undefined && part !== "",
    )
    if (!inside.every((part) => SITE_SEGMENT.test(part))) return notFound()
    const response = await site(env, round, runId, inside, directory)
    return response === undefined ? notFound() : withSiteCookie(response, round, runId)
  }

  const cookie = SITE_COOKIE.exec(request.headers.get("cookie") ?? "")
  const owner = cookie?.[1]
  const owned = cookie?.[2]
  if (owner !== undefined && owned !== undefined) {
    const inside = segments.filter((part) => part !== "")
    if (inside.every((part) => SITE_SEGMENT.test(part))) {
      const response = await site(env, owner, owned, inside, directory)
      if (response !== undefined) return response
    }
  }
  return notFound()
}

/** The Worker module: every request goes to {@link handle}. */
export default {
  fetch: (request: Request, env: WorkerEnv) => handle(request, env),
}
