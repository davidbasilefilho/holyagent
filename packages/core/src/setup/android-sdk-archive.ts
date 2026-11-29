import { win32 } from "node:path"

import { Context, Effect, Option } from "effect"

import { fileSystem, type nodeFileSystem } from "../ports/filesystem.ts"
import type { Env } from "./environment.ts"
import { localGraphicalHostUnavailable } from "./form.ts"
import { comparableToolPath, Shell, toolPathExclusions } from "./shell.ts"
import { windowsSystem32 } from "./windows-system.ts"

/** Google's exact Windows Command-line Tools download accepted by this importer. */
export const WINDOWS_ANDROID_SDK_ARCHIVE = "commandlinetools-win-15859902_latest.zip"
// Google publishes the byte count in repository2-3.xml and SHA-256 in the Studio download table.
const official = {
  bytes: 155_655_386,
  sha256: "90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a",
}

/** Test-only pin for exercising the real local extraction boundary with a tiny synthetic ZIP. */
export class AndroidSdkArchivePin extends Context.Service<
  AndroidSdkArchivePin,
  { readonly bytes: number; readonly sha256: string }
>()("holyagent/setup/AndroidSdkArchivePin") {}

/** The ZIP was explicitly selected by the caller, never fetched by HolyAgent. */
export interface AndroidSdkArchiveOptions {
  readonly cwd: string
  readonly sdk: string
  readonly archive: string
  readonly mode: "preview" | "apply"
  readonly platform?: string
}

/** Local Command-line Tools import evidence, not SDK packages, licensing or device readiness. */
export type AndroidSdkArchiveReport =
  | { readonly status: "preview" | "imported"; readonly path: string }
  | { readonly status: "unavailable"; readonly reason: string }

const unavailable = (reason: string): AndroidSdkArchiveReport => ({ status: "unavailable", reason })

// The fixed script receives paths as data via an isolated environment. In particular, do not
// expand the ZIP, use a mutable text/script file, run sdkmanager, or use Expand-Archive on a path
// reopened after checking the hash. Preview uses no compiler, staging, or write operations.
const importScript = String.raw`
$ErrorActionPreference = 'Stop'
$code = 'archive-unverified'
$stage = $null
$pins = [Collections.Generic.List[IDisposable]]::new()
$zip = $null
$inputFile = $null
function Attr([string] $p) {
  try { return [IO.File]::GetAttributes($p) }
  catch {
    $e = $_.Exception
    while ($null -ne $e.InnerException) { $e = $e.InnerException }
    if ($e -is [IO.FileNotFoundException] -or $e -is [IO.DirectoryNotFoundException]) { return $null }
    throw
  }
}
function Plain([string] $p, [bool] $wantDirectory) {
  $a = Attr $p
  if ($null -eq $a -or ($a -band [IO.FileAttributes]::ReparsePoint) -or
      [bool]($a -band [IO.FileAttributes]::Directory) -ne $wantDirectory) { throw 'unsafe path' }
}
function NativePin([string] $p, [bool] $directory) {
  # FILE_FLAG_OPEN_REPARSE_POINT. Directories additionally need FILE_FLAG_BACKUP_SEMANTICS.
  $access = if ($directory) { [uint32]0x81 } else { [uint32]2147483648 }
  $flags = if ($directory) { [uint32]0x02200000 } else { [uint32]0x00200000 }
  # Directory handles forbid rename/delete. The actual input also denies writes.
  $share = if ($directory) { [uint32]3 } else { [uint32]1 }
  $h = $createFile.Invoke($null, [object[]]@($p, $access, $share, [IntPtr]::Zero, [uint32]3, $flags, [IntPtr]::Zero))
  if ($h.ToInt64() -eq -1) { throw 'could not lock path' }
  return [Microsoft.Win32.SafeHandles.SafeFileHandle]::new($h, $true)
}
function PathChain([string] $path, [bool] $pin) {
  $root = [IO.Path]::GetPathRoot($path)
  if ([IO.DriveInfo]::new($root).DriveType -ne [IO.DriveType]::Fixed) { throw 'non-local drive' }
  $p = $root
  Plain $p $true
  foreach ($part in $path.Substring($root.Length).Split('\')) {
    if ($part.Length -eq 0) { continue }
    $p = [IO.Path]::Combine($p, $part)
    Plain $p $true
    if ($pin) { $pins.Add((NativePin $p $true)); Plain $p $true }
  }
}
function UserOwnedDirectory([string] $p) {
  $previous = $script:code
  $script:code = 'target-acl-read'
  $acl = [IO.Directory]::GetAccessControl($p)
  $type = [Security.Principal.SecurityIdentifier]
  $allowed = @($sid.Value, 'S-1-5-18', 'S-1-5-32-544')
  $script:code = 'target-acl-owner-read'
  $owner = $acl.GetOwner($type)
  if ($null -eq $owner -or $allowed -notcontains $owner.Value) {
    $script:code = 'target-acl-owner'
    throw 'unexpected owner'
  }
  $script:code = 'target-acl-descriptor'
  $bytes = $acl.GetSecurityDescriptorBinaryForm()
  $raw = [Security.AccessControl.RawSecurityDescriptor]::new([byte[]]$bytes, 0)
  $dacl = $raw.DiscretionaryAcl
  if ($null -eq $dacl) { $script:code = 'target-acl-null-dacl'; throw 'missing DACL' }
  for ($i = 0; $i -lt $dacl.Count; $i++) {
    $script:code = 'target-acl-ace-read'
    $ace = $dacl.get_Item($i)
    if ($ace -isnot [Security.AccessControl.CommonAce]) {
      $script:code = 'target-acl-unsupported-ace'
      throw 'unexpected ACE'
    }
    $qualifier = [int]$ace.AceQualifier
    $flags = [int]$ace.AceFlags
    $allow = [int][Security.AccessControl.AceQualifier]::AccessAllowed
    $inheritOnly = [int][Security.AccessControl.AceFlags]::InheritOnly
    if ($qualifier -eq $allow -and ($flags -band $inheritOnly) -eq 0 -and
        ($ace.AccessMask -band 0x500d0156) -ne 0 -and
        $allowed -notcontains $ace.SecurityIdentifier.Value) {
      $script:code = 'target-acl-untrusted-write'
      throw 'shared writable directory'
    }
  }
  $script:code = $previous
}
function NewUserDirectory([string] $p) {
  $acl = [Security.AccessControl.DirectorySecurity]::new()
  $acl.SetAccessRuleProtection($true, $false)
  $acl.SetOwner($sid)
  foreach ($allowedSid in @($sid.Value, 'S-1-5-18', 'S-1-5-32-544')) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new(
      [Security.Principal.SecurityIdentifier]::new($allowedSid),
      [Security.AccessControl.FileSystemRights]::FullControl,
      [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit',
      [Security.AccessControl.PropagationFlags]::None,
      [Security.AccessControl.AccessControlType]::Allow)
    $acl.AddAccessRule($rule)
  }
  [void][IO.Directory]::CreateDirectory($p, $acl)
  Plain $p $true
  UserOwnedDirectory $p
}
function CheckTarget([bool] $create) {
  $script:code = 'target-redirected'
  PathChain $local $false
  $profile = $env:HA_PROFILE
  $script:code = 'target-containment'
  if (!$local.StartsWith($profile + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'non-local profile' }
  $profilePart = $local
  while ($true) {
    $script:code = 'target-acl'
    UserOwnedDirectory $profilePart
    if ($profilePart -eq $profile) { break }
    $script:code = 'target-containment'
    $profilePart = [IO.Path]::GetDirectoryName($profilePart)
    if ([string]::IsNullOrEmpty($profilePart)) { throw 'non-local profile' }
  }
  foreach ($p in @($android, $sdk, $parent)) {
    $script:code = 'target-redirected'
    if ($null -eq (Attr $p)) {
      if (!$create) { return }
      $script:code = 'target-create'
      NewUserDirectory $p
    }
    Plain $p $true
    $script:code = 'target-acl'
    UserOwnedDirectory $p
    if ($create) {
      $script:code = 'target-pin'
      $pins.Add((NativePin $p $true))
      $script:code = 'target-redirected'
      Plain $p $true
      $script:code = 'target-acl'
      UserOwnedDirectory $p
    }
  }
  if ($null -ne (Attr $target)) { $script:code = 'target-exists'; throw 'target exists' }
}
try {
  $code = 'native-guard-unavailable'
  # In-memory P/Invoke instead of Add-Type compiling files in a user-controlled TEMP directory.
  $assembly = [AppDomain]::CurrentDomain.DefineDynamicAssembly(
    [Reflection.AssemblyName]::new('HolyAgentAndroidArchive'), [Reflection.Emit.AssemblyBuilderAccess]::Run)
  $module = $assembly.DefineDynamicModule('Guard')
  $type = $module.DefineType('HolyAgentArchiveGuard', [Reflection.TypeAttributes]'Public, Abstract, Sealed')
  $method = $type.DefinePInvokeMethod('OpenFile', 'kernel32.dll', 'CreateFileW',
    [Reflection.MethodAttributes]'Public, Static, PinvokeImpl',
    [Reflection.CallingConventions]::Standard, [IntPtr],
    [Type[]]@([string], [uint32], [uint32], [IntPtr], [uint32], [uint32], [IntPtr]),
    [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Unicode)
  $method.SetImplementationFlags($method.GetMethodImplementationFlags() -bor [Reflection.MethodImplAttributes]::PreserveSig)
  $createFile = $type.CreateType().GetMethod('OpenFile')
  $code = 'archive-unverified'
  $path = $env:HA_ARCHIVE
  $local = $env:HA_LOCAL
  $android = [IO.Path]::Combine($local, 'Android')
  $sdk = [IO.Path]::Combine($android, 'Sdk')
  $parent = [IO.Path]::Combine($sdk, 'cmdline-tools')
  $target = [IO.Path]::Combine($parent, 'latest')
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
  PathChain ([IO.Path]::GetDirectoryName($path)) $true
  Plain $path $false
  $inputHandle = NativePin $path $false
  $pins.Add($inputHandle)
  Plain $path $false
  $inputFile = [IO.FileStream]::new($inputHandle, [IO.FileAccess]::Read)
  if ($inputFile.Length -ne [long]$env:HA_BYTES) { throw 'size mismatch' }
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $hash = [BitConverter]::ToString($sha.ComputeHash($inputFile)).Replace('-', '').ToLowerInvariant() }
  finally { $sha.Dispose() }
  if ($hash -cne $env:HA_SHA) { throw 'checksum mismatch' }
  $inputFile.Position = 0
  [void][Reflection.Assembly]::Load('System.IO.Compression, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089')
  $zip = [IO.Compression.ZipArchive]::new($inputFile, [IO.Compression.ZipArchiveMode]::Read, $true)
  $entries = [Collections.Generic.Dictionary[string,IO.Compression.ZipArchiveEntry]]::new([StringComparer]::OrdinalIgnoreCase)
  $rootEntry = $false
  $total = [long]0
  $code = 'archive-layout'
  if ($zip.Entries.Count -gt 12000) { throw 'too many entries' }
  foreach ($e in $zip.Entries) {
    $name = $e.FullName
    if (!$name.StartsWith('cmdline-tools/', [StringComparison]::Ordinal) -or $name.Contains('//') -or
        ($e.ExternalAttributes -band 0x400) -or
        (($e.ExternalAttributes -shr 16) -band 0xf000) -notin @(0, 0x4000, 0x8000)) { throw 'unsupported entry' }
    $relative = $name.Substring(14)
    $dir = $relative.EndsWith('/')
    $relative = $relative.TrimEnd('/')
    if ($relative.Length -eq 0) {
      if ($rootEntry -or $name -cne 'cmdline-tools/') { throw 'invalid root entry' }
      $rootEntry = $true
      continue
    }
    if ($relative.Length -gt 220) { throw 'path too long' }
    foreach ($part in $relative.Split('/')) {
      if ($part -notmatch '^[A-Za-z0-9_+-][A-Za-z0-9_.+-]*$' -or $part.EndsWith('.') -or
          $part -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)') { throw 'unsafe path entry' }
    }
    if ($entries.ContainsKey($relative)) { throw 'duplicate entry' }
    if ($dir) {
      if ($e.Length -ne 0) { throw 'bad directory size' }
      $entries.Add($relative, $null)
    } else {
      $total += $e.Length
      if ($e.Length -lt 0 -or $total -gt 400000000) { throw 'uncompressed size limit' }
      $entries.Add($relative, $e)
    }
  }
  foreach ($relative in $entries.Keys) {
    $lastSlash = $relative.LastIndexOf('/')
    while ($lastSlash -ge 0) {
      $ancestor = $relative.Substring(0, $lastSlash)
      if ($entries.ContainsKey($ancestor) -and $null -ne $entries[$ancestor]) { throw 'file ancestor' }
      $lastSlash = $ancestor.LastIndexOf('/')
    }
  }
  foreach ($expected in @('source.properties', 'bin/avdmanager.bat', 'bin/sdkmanager.bat', 'lib/sdkmanager-classpath.jar')) {
    if (!$entries.ContainsKey($expected) -or $null -eq $entries[$expected] -or
        $entries[$expected].Length -le 0) { throw 'missing command-line tools' }
  }
  CheckTarget $false
  if ($env:HA_MODE -eq 'preview') { [Console]::WriteLine('preview'); exit 0 }
  # Pin each existing destination ancestor before opening/creating the next.
  $code = 'target-pin'
  PathChain $local $true
  CheckTarget $true
  $code = 'extraction-failed'
  $stage = [IO.Path]::Combine($parent, '.holyagent-import-' + [Guid]::NewGuid().ToString('N'))
  NewUserDirectory $stage
  $buffer = [byte[]]::new(65536)
  foreach ($relative in $entries.Keys) {
    $item = $entries[$relative]
    if ($null -eq $item) { continue }
    $out = [IO.Path]::Combine($stage, $relative.Replace('/', '\'))
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($out))
    $reader = $item.Open()
    try {
      $writer = [IO.FileStream]::new($out, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
      try {
        $written = [long]0
        while (($read = $reader.Read($buffer, 0, $buffer.Length)) -gt 0) {
          $written += $read
          if ($written -gt $item.Length) { throw 'entry expanded beyond its length' }
          $writer.Write($buffer, 0, $read)
        }
        if ($written -ne $item.Length) { throw 'entry size mismatch' }
      } finally { $writer.Dispose() }
    } finally { $reader.Dispose() }
  }
  Plain $stage $true
  UserOwnedDirectory $stage
  $code = 'target-exists'
  if ($null -ne (Attr $target)) { throw 'target exists' }
  $code = 'publish-failed'
  [IO.Directory]::Move($stage, $target)
  $stage = $null
  [Console]::WriteLine('imported')
} catch {
  [Console]::WriteLine($code)
} finally {
  if ($null -ne $stage) {
    try { Plain $stage $true; UserOwnedDirectory $stage; [IO.Directory]::Delete($stage, $true) } catch {}
  }
  if ($null -ne $zip) { $zip.Dispose() }
  if ($null -ne $inputFile) { $inputFile.Dispose() }
  foreach ($handle in $pins) { $handle.Dispose() }
}
`

// Keep the readable source without spending Windows' command-line budget on indentation or
// standalone comments. The fixed script contains no here-strings or line continuation marks.
const encodedScript = () =>
  Buffer.from(
    importScript
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#"))
      .join("\n"),
    "utf16le",
  ).toString("base64")
const normalized = (path: string) => {
  const normalizedPath = comparableToolPath(win32, path)
  return normalizedPath === win32.parse(normalizedPath).root
    ? normalizedPath
    : normalizedPath.replace(/\\$/, "")
}
const localPath = (path: string) =>
  /^[A-Za-z]:[\\/][^:]*$/u.test(path) &&
  !/["<>|?*\p{Cc}]/u.test(path) &&
  path
    .slice(3)
    .split(/[\\/]/)
    .every((segment) => !/[. ]$/.test(segment))
const inside = (root: string, path: string) => {
  const relative = win32.relative(normalized(root), normalized(path))
  return relative !== ".." && !relative.startsWith("..\\") && !win32.isAbsolute(relative)
}
const same = (left: string, right: string) =>
  win32.relative(normalized(left), normalized(right)) === ""
const dosAlias = /^[^\\/:. ]{1,6}~[1-9][0-9]*(?:\.[^\\/:. ]{1,3})?$/i

// Resolve each spelling inside its already-verified physical parent. Windows short names may
// legitimately differ from realpath, but junctions and redirects cannot grant containment.
const canonicalDirectory = (
  fs: Pick<typeof nodeFileSystem, "lstatSync" | "realpathSync">,
  input: string,
): string | undefined => {
  const path = normalized(input)
  const root = win32.parse(path).root
  let lexical = root
  let physical = root
  for (const part of path.slice(root.length).split("\\").filter(Boolean)) {
    lexical = win32.join(lexical, part)
    const stat = fs.lstatSync(lexical)
    if (!stat.isDirectory() || stat.isSymbolicLink()) return undefined
    const real = normalized(fs.realpathSync(lexical))
    if (
      !localPath(real) ||
      !same(win32.dirname(real), physical) ||
      (!same(real, win32.join(physical, part)) && !dosAlias.test(part))
    )
      return undefined
    physical = real
  }
  return physical
}
const envValue = (env: Env, name: string) =>
  env[name] ?? env[Object.keys(env).find((key) => key.toUpperCase() === name) ?? name]

const failures: Readonly<Record<string, string>> = {
  "archive-unverified": `the selected ZIP did not match Google's pinned Windows download ${WINDOWS_ANDROID_SDK_ARCHIVE}`,
  "archive-layout": "the ZIP's contents did not match the expected Command-line Tools layout",
  "target-redirected": "the default SDK path is redirected or not a plain local directory",
  "target-containment": "the default SDK path is outside the verified Windows user profile",
  "target-acl": "the default SDK directory owner or access permissions could not be verified",
  "target-acl-read": "Windows could not read the SDK directory access permissions",
  "target-acl-owner-read": "Windows could not read the SDK directory owner",
  "target-acl-owner": "the SDK directory does not have a trusted owner",
  "target-acl-descriptor": "Windows could not decode the SDK directory security descriptor",
  "target-acl-null-dacl": "the SDK directory has no discretionary access control list",
  "target-acl-ace-read": "Windows could not read an SDK directory access rule",
  "target-acl-unsupported-ace": "the SDK directory has an unsupported access rule",
  "target-acl-untrusted-write": "the SDK directory grants write access to an untrusted identity",
  "target-pin": "the default SDK directory could not be locked against replacement",
  "target-create": "a private directory for the default SDK could not be created",
  "target-exists": "the existing cmdline-tools/latest was kept unchanged",
  "native-guard-unavailable": "Windows could not establish the native import guard",
  "extraction-failed": "the ZIP could not be safely staged",
  "publish-failed":
    "the verified Command-line Tools could not be installed without replacing an existing directory",
}

/**
 * Verify and optionally unpack the exact, user-supplied Windows SDK ZIP. Only the default local
 * user's cmdline-tools/latest can be created. No SDK tool, URL, package or license is executed.
 */
export const importWindowsAndroidSdkArchive = Effect.fn("importWindowsAndroidSdkArchive")(
  function* (env: Env, options: AndroidSdkArchiveOptions) {
    const platform = options.platform ?? process.platform
    if (platform !== "win32" || localGraphicalHostUnavailable(env, platform) !== undefined)
      return unavailable("the Windows SDK ZIP import requires local Windows setup")
    const profile = envValue(env, "USERPROFILE")
    if (profile === undefined || !localPath(profile) || same(profile, win32.parse(profile).root))
      return unavailable("the current Windows user profile could not be verified")
    const local = envValue(env, "LOCALAPPDATA") ?? win32.join(profile, "AppData", "Local")
    if (
      !localPath(local) ||
      !localPath(options.sdk) ||
      !same(options.sdk, win32.join(local, "Android", "Sdk"))
    )
      return unavailable(failures["target-containment"]!)
    if (!localPath(options.archive) || win32.extname(options.archive).toLowerCase() !== ".zip")
      return unavailable(
        "select an absolute local path to the original Windows Command-line Tools ZIP",
      )
    const fs = yield* fileSystem
    const system32 = yield* windowsSystem32()
    if (system32 === undefined)
      return unavailable("the native Windows system directory could not be verified")
    const system = win32.dirname(system32)
    const psHome = win32.join(system32, "WindowsPowerShell", "v1.0")
    const executable = win32.join(psHome, "powershell.exe")
    const target = win32.join(options.sdk, "cmdline-tools", "latest")
    const verified = yield* Effect.try(() => {
      const physicalProfile = canonicalDirectory(fs, profile)
      const physicalLocal = canonicalDirectory(fs, local)
      if (physicalProfile === undefined || physicalLocal === undefined)
        return { reason: failures["target-redirected"]! }
      if (same(physicalLocal, physicalProfile) || !inside(physicalProfile, physicalLocal))
        return { reason: failures["target-containment"]! }
      const roots = toolPathExclusions(
        win32,
        options.cwd,
        { includeCheckout: true, home: physicalProfile },
        fs,
      )
      const physicalTarget = win32.join(physicalLocal, "Android", "Sdk", "cmdline-tools", "latest")
      if (
        roots !== undefined &&
        roots.every(
          (root) =>
            !inside(root, target) && !inside(root, physicalTarget) && !inside(root, executable),
        ) &&
        same(fs.realpathSync(executable), executable) &&
        fs.lstatSync(executable).isFile() &&
        !fs.lstatSync(executable).isSymbolicLink()
      )
        return { physicalProfile, physicalLocal }
      return { reason: "the local Windows SDK or native PowerShell path could not be verified" }
    }).pipe(
      Effect.orElseSucceed(() => ({
        reason: "the local Windows SDK or native PowerShell path could not be verified",
      })),
    )
    if ("reason" in verified) return unavailable(verified.reason)
    const shell = yield* Shell
    const pin = Option.getOrElse(yield* Effect.serviceOption(AndroidSdkArchivePin), () => official)
    const result = yield* shell
      .run(
        executable,
        ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encodedScript()],
        {
          cwd: system32,
          replaceEnv: true,
          stdin: "closed",
          env: {
            SystemRoot: normalized(system),
            WINDIR: normalized(system),
            PATH: system32,
            PSModulePath: win32.join(psHome, "Modules"),
            HA_PROFILE: verified.physicalProfile,
            HA_LOCAL: verified.physicalLocal,
            HA_ARCHIVE: normalized(options.archive),
            HA_MODE: options.mode,
            HA_BYTES: String(pin.bytes),
            HA_SHA: pin.sha256,
          },
        },
      )
      .pipe(Effect.timeoutOption("2 minutes"))
    if (Option.isNone(result))
      return unavailable("the local ZIP import timed out; rerun setup to verify the selected SDK")
    const status = result.value.stdout.trim()
    if (
      result.value.exitCode === 0 &&
      status === (options.mode === "preview" ? "preview" : "imported")
    )
      return { status, path: target } satisfies AndroidSdkArchiveReport
    return unavailable(
      Object.hasOwn(failures, status)
        ? failures[status]!
        : "the local ZIP could not be verified or imported",
    )
  },
)
