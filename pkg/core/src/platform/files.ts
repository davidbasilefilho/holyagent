import { statSync, type Stats } from "node:fs"
import { mkdir, open, readFile, stat, unlink, writeFile as writeNodeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { text } from "node:stream/consumers"

import { bunRuntime } from "./bun.ts"

// Bun drops a leading UTF-8 byte order mark from the text it reads; Node keeps it as U+FEFF, which
// `JSON.parse` rejects.
const withoutBom = (content: string): string =>
  content.startsWith("\uFEFF") ? content.slice(1) : content

/**
 * A file's whole text, decoded as UTF-8 without a leading byte order mark: `Bun.file().text()` on
 * Bun, `fs.readFile` on Node.
 */
export const readText = (path: string | URL): Promise<string> => {
  const bun = bunRuntime()
  return bun === undefined ? readFile(path, "utf8").then(withoutBom) : bun.file(path).text()
}

/** A file's bytes: `Bun.file().bytes()` on Bun, `fs.readFile` on Node. */
export const readBytes = (path: string | URL): Promise<Uint8Array> => {
  const bun = bunRuntime()
  return bun === undefined ? readFile(path) : bun.file(path).bytes()
}

/**
 * A file's text parsed as JSON, a leading byte order mark ignored: `Bun.file().json()` on Bun,
 * `fs.readFile` and `JSON.parse` on Node.
 */
export const readJson = (path: string | URL): Promise<unknown> => {
  const bun = bunRuntime()
  return bun === undefined
    ? readFile(path, "utf8").then((content): unknown => JSON.parse(withoutBom(content)))
    : bun.file(path).json()
}

/**
 * The bytes of a file from `start` up to (not including) `end`, fewer when the file is shorter, so
 * a large file costs no more than the range, and a range far past the end of a small file costs
 * nothing more than the file: a slice of `Bun.file()` on Bun, one positioned read on Node into a
 * buffer no larger than what the file has from `start`.
 */
export const readByteRange = (path: string, start: number, end: number): Promise<Uint8Array> => {
  const bun = bunRuntime()
  if (bun !== undefined) return bun.file(path).slice(start, end).bytes()
  return open(path, "r").then((handle) =>
    handle
      .stat()
      .then(({ size }) => {
        const length = Math.max(0, Math.min(end - start, size - start))
        return handle
          .read(Buffer.alloc(length), 0, length, start)
          .then(({ buffer, bytesRead }) => buffer.subarray(0, bytesRead))
      })
      .then(
        (bytes) => handle.close().then(() => bytes),
        (error: unknown) => handle.close().then(() => Promise.reject(error)),
      ),
  )
}

/** The text of at most the first `bytes` bytes of a file, decoded as UTF-8. */
export const readTextPrefix = (path: string, bytes: number): Promise<string> =>
  readByteRange(path, 0, bytes).then((range) => new TextDecoder().decode(range))

/**
 * Whether a regular file (or a link to one) exists at the path; false for a folder or nothing, as
 * `Bun.file().exists()` answers.
 */
export const fileExists = (path: string | URL): Promise<boolean> => {
  const bun = bunRuntime()
  return bun === undefined
    ? stat(path).then(
        (stats) => stats.isFile(),
        () => false,
      )
    : bun.file(path).exists()
}

/**
 * A file's size in bytes, 0 when nothing is there or it cannot be looked at (a folder above it that
 * cannot be read), as `Bun.file().size` answers.
 */
export const fileSize = (path: string): number => {
  const bun = bunRuntime()
  if (bun !== undefined) return bun.file(path).size
  try {
    return statSync(path, { throwIfNoEntry: false })?.size ?? 0
  } catch {
    return 0
  }
}

/** A file's status, following links: `Bun.file().stat()` on Bun, `fs.stat` on Node. */
export const fileStat = (path: string): Promise<Stats> => {
  const bun = bunRuntime()
  return bun === undefined ? stat(path) : bun.file(path).stat()
}

// Bun answers a path below a file with ENOTDIR; Node's recursive `mkdir` says EEXIST.
const notADirectory = (error: unknown, folder: string): unknown =>
  (error as NodeJS.ErrnoException).code === "EEXIST"
    ? Object.assign(new Error(`ENOTDIR: not a directory, mkdir '${folder}'`), {
        code: "ENOTDIR",
        errno: -20,
        syscall: "mkdir",
        path: folder,
      })
    : error

/**
 * Writes a file whole, making the folders above it first, as `Bun.write` does; gives the number of
 * bytes written. A folder above it that is a file fails with `ENOTDIR` on both runtimes.
 */
export const writeFileAt = (path: string, data: string | Uint8Array): Promise<number> => {
  const bun = bunRuntime()
  if (bun !== undefined) return bun.write(path, data, { createPath: true })
  const folder = dirname(path)
  return mkdir(folder, { recursive: true })
    .catch((error: unknown) => Promise.reject(notADirectory(error, folder)))
    .then(() => writeNodeFile(path, data))
    .then(() => (typeof data === "string" ? Buffer.byteLength(data) : data.byteLength))
}

/** Removes a file: `Bun.file().delete()` on Bun, `fs.unlink` on Node. A missing file fails. */
export const removeFile = (path: string): Promise<void> => {
  const bun = bunRuntime()
  return bun === undefined ? unlink(path) : bun.file(path).delete()
}

/**
 * The whole standard input as text: `Bun.stdin` on Bun, Node's stream consumer on Node. The signal
 * lets go of a pipe that stays open, which would otherwise keep the process alive.
 */
export const readStdin = async (signal?: AbortSignal): Promise<string> => {
  const bun = bunRuntime()
  if (bun === undefined) {
    signal?.addEventListener("abort", () => process.stdin.destroy())
    return text(process.stdin)
  }
  const reader = bun.stdin.stream().getReader()
  signal?.addEventListener("abort", () => void reader.cancel())
  const decoder = new TextDecoder()
  let read = ""
  for (let part = await reader.read(); !part.done; part = await reader.read())
    read += decoder.decode(part.value, { stream: true })
  return read + decoder.decode()
}
