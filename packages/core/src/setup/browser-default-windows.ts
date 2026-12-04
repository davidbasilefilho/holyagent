import { Buffer } from "node:buffer"
import { win32 } from "node:path"

import { Effect, Option, Schema } from "effect"

import { type Env, firstNonEmpty } from "./environment.ts"
import { Shell } from "./shell.ts"

const protocolExecutables = Schema.fromJsonString(
  Schema.Struct({ http: Schema.String, https: Schema.String }),
)

// Ask Windows for the executable part of the effective current-user association. Do not invoke
// its handler, infer it from a ProgID prefix, or allow Shell registry repair during the query.
// https://learn.microsoft.com/windows/win32/api/shlwapi/nf-shlwapi-assocquerystringw
// https://learn.microsoft.com/windows/win32/shell/assocf_str
const probe = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')
Microsoft.PowerShell.Utility\Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
using System.Text;

public static class HolyAgentProtocolAssociation {
    private const uint NotTruncate = 0x20;
    private const uint NoFixups = 0x100;
    private const uint IsProtocol = 0x1000;
    private const uint Executable = 2;

    [DllImport("shlwapi.dll", EntryPoint = "AssocQueryStringW", ExactSpelling = true,
        CharSet = CharSet.Unicode)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern int Query(uint flags, uint value, string association, string verb,
        [Out] StringBuilder output, ref uint size);

    public static string ExecutableFor(string protocol) {
        uint size = 4096;
        var output = new StringBuilder((int)size);
        return Query(IsProtocol | NoFixups | NotTruncate, Executable, protocol, null,
            output, ref size) == 0 && output.Length != 0 ? output.ToString() : null;
    }
}
'@
@{
    http = [HolyAgentProtocolAssociation]::ExecutableFor('http')
    https = [HolyAgentProtocolAssociation]::ExecutableFor('https')
} | Microsoft.PowerShell.Utility\ConvertTo-Json -Compress
`
const encodedProbe = Buffer.from(probe, "utf16le").toString("base64")
const systemPath = /^[a-z]:[/\\][^<>:"|?*]+$/i
const localExe = /^(?:\\\\\?\\)?[a-z]:[/\\][^<>:"|?*]+\.exe$/i
// Cold Windows PowerShell can spend over six seconds starting and compiling this
// read-only probe. Bound it without discarding valid associations on a slow host.
const timeout = 20_000
const maxOutput = 64 * 1024

const noControls = (value: string) =>
  Array.from(value).every((character) => {
    const code = character.charCodeAt(0)
    return code >= 0x20 && code !== 0x7f
  })

const variable = (env: Env, name: string): string | undefined =>
  env[name] ?? Object.entries(env).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]

/** Queries both current-user URL associations without opening a URL or changing Windows defaults. */
export const windowsDefaultExecutables = Effect.fn("windowsDefaultExecutables")(function* (
  env: Env,
  _cwd: string,
): Effect.fn.Return<{ readonly http: string; readonly https: string } | undefined, never, Shell> {
  const system = firstNonEmpty(variable(env, "SystemRoot"), variable(env, "WINDIR"))
  if (
    system === undefined ||
    !systemPath.test(system) ||
    !noControls(system) ||
    win32.normalize(system) !== system.replaceAll("/", "\\")
  )
    return undefined
  const root = win32.normalize(system)
  const powershell = win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
  const shell = yield* Shell
  const result = yield* shell
    .run(
      powershell,
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encodedProbe],
      {
        // The project directory must not participate in loading an executable or a Windows DLL.
        cwd: root,
        stdin: "closed",
      },
    )
    .pipe(Effect.timeoutOption(timeout))
  if (
    Option.isNone(result) ||
    result.value.exitCode !== 0 ||
    result.value.stdout.length > maxOutput
  )
    return undefined

  const parsed = yield* Schema.decodeUnknownEffect(protocolExecutables)(result.value.stdout, {
    onExcessProperty: "error",
  }).pipe(Effect.option)
  if (Option.isNone(parsed)) return undefined
  const { http, https } = parsed.value
  return localExe.test(http) && noControls(http) && localExe.test(https) && noControls(https)
    ? { http, https }
    : undefined
})
