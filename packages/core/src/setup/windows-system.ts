import { win32 } from "node:path"

import { Context, Effect, Option } from "effect"

import { importBunFfi } from "../platform/index.ts"
import { comparableToolPath } from "./shell.ts"

/** A virtual Windows system directory for hermetic host fixtures. */
export class WindowsSystemDirectory extends Context.Service<WindowsSystemDirectory, string>()(
  "holyagent/setup/WindowsSystemDirectory",
) {}

const nativeSystemDirectory = Effect.fn("nativeWindowsSystemDirectory")(function* () {
  if (process.platform !== "win32" || process.arch !== "x64") return undefined
  // Kernel32 is a loaded Windows system DLL. Query the OS, never a caller-provided executable
  // search path or a drive chosen from SYSTEMROOT/WINDIR.
  const ffi = yield* Effect.tryPromise(() => importBunFfi()).pipe(Effect.option)
  if (Option.isNone(ffi)) return undefined
  const { dlopen, FFIType, ptr } = ffi.value
  return yield* Effect.acquireUseRelease(
    Effect.try(() =>
      dlopen("kernel32.dll", {
        GetSystemDirectoryW: { args: [FFIType.ptr, FFIType.u32], returns: FFIType.u32 },
      }),
    ),
    ({ symbols }) =>
      Effect.try(() => {
        const path = new Uint16Array(512)
        const length = symbols.GetSystemDirectoryW(ptr(path), path.length)
        return length > 0 && length < path.length
          ? String.fromCharCode(...path.subarray(0, length))
          : undefined
      }),
    (library) => Effect.sync(() => library.close()),
  ).pipe(Effect.orElseSucceed(() => undefined))
})

/** Get the operating system's System32 directory without trusting caller environment variables. */
export const windowsSystem32 = Effect.fn("windowsSystem32")(function* () {
  const injected = yield* Effect.serviceOption(WindowsSystemDirectory)
  const path = Option.isSome(injected) ? injected.value : yield* nativeSystemDirectory()
  if (path === undefined) return undefined
  const root = comparableToolPath(win32, path)
  return /^[a-z]:\\[^:]+\\system32$/i.test(root) && !/["<>|?*\p{Cc}]/u.test(root) ? root : undefined
})
