import { BILLION_CONTEXT_GUARDRAILS_FILE } from "../pi/bash/guardrails.ts"
import { FFF_NATIVE_HOSTS, FFF_OVERRIDE_SETTINGS } from "../pi/fff/settings.ts"
import { type PiPackageName, piPackageSpecifier } from "./pi-packages.ts"
import { PYPI_PACKAGE_VERSIONS, type PypiPackageName } from "./pypi-packages.ts"
import type { PiProvider } from "./schema.ts"

/**
 * The forms a capability takes: `system` where the system gives agents a screen of their own,
 * `headless` on another machine with no graphical session (a server, CI, a cloud session) and
 * `normal` everywhere else. Setup and doctor detect the form from the machine (`detectForm`) unless
 * `--form` names one.
 */
export const CAPABILITY_FORMS = ["headless", "normal", "system"] as const
/** One capability form. */
export type CapabilityForm = (typeof CAPABILITY_FORMS)[number]

/**
 * An MCP server a capability adds to Pi's own MCP extension. The HolyAgent extension registers it
 * (`pi.registerMcpServer`) in the sessions that use it, so it always runs at the range of the build
 * and writes no file of the user's.
 */
export interface McpServer {
  /** The name the server is registered under. */
  readonly name: string
  /** The command that starts it. */
  readonly command: string
  /** The arguments of the command. */
  readonly args: ReadonlyArray<string>
  /**
   * True for a server that drives a Chromium it does not start: the extension registers it through
   * `holyagent browser-server`, which starts a headless Chromium (see `findChromium`) with a
   * temporary profile, runs the server against it and removes both when the server ends.
   */
  readonly launchesChromium?: true
}

/**
 * An official MCP server of a model provider, which that provider's capability adds to Pi's own MCP
 * extension. Unlike {@link McpServer} it belongs to no screen Assignment: the extension registers it
 * in the session of a specialist whose kind `grantedTo` names, with the key read from the
 * environment variable `keyEnv`, so the key stays out of every file and a session without the key
 * registers nothing.
 */
export interface ProviderMcpServer {
  /** The name it is registered under; Pi names its tools `mcp__<name>__<tool>`. */
  readonly name: string
  /** What it offers, in a sentence, for Pi's MCP listing and tool search. */
  readonly description: string
  /**
   * Which specialists get it: `search` for the readers (web search, page reading), `visual` for the
   * agents that inspect renders (image understanding); a server with both kinds of tool names
   * both.
   */
  readonly grantedTo: ReadonlyArray<"search" | "visual">
  /** The environment variable that holds the provider's key, which setup and doctor check. */
  readonly keyEnv: string
  /** How Pi reaches the server; a value `${NAME}` is read from the environment by Pi. */
  readonly transport:
    | {
        readonly type: "stdio"
        readonly command: string
        readonly args: ReadonlyArray<string>
        readonly env: Readonly<Record<string, string>>
      }
    | {
        readonly type: "http"
        readonly url: string
        readonly headers: Readonly<Record<string, string>>
      }
}

/**
 * What a capability installs in one form: Pi packages (by npm name, with a minimum version) and MCP
 * servers.
 */
export interface FormContent {
  /** The Pi packages the form loads; their versions are the ranges of `pi-packages.json`. */
  readonly packages: ReadonlyArray<PiPackageName>
  /** The MCP servers the form adds, registered by the extension; empty for most capabilities. */
  readonly mcpServers: ReadonlyArray<McpServer>
  /** The official provider MCP servers the form adds (see {@link ProviderMcpServer}); empty for most. */
  readonly providerMcpServers?: ReadonlyArray<ProviderMcpServer>
  /** What the form needs of the system besides the capability's own `needs`. */
  readonly needs?: ReadonlyArray<SystemNeed>
  /**
   * Whether doctor and setup check that a browser is paired with the browser extension the form's
   * MCP server drives (see `readBrowsePairing`).
   */
  readonly pairing?: true
}

/** A form the capability does not have on this kind of machine, with the reason doctor prints. */
export interface FormUnavailable {
  /** Why the capability is not offered in this form. */
  readonly unavailable: string
}

/** One system requirement of a capability, which doctor checks. */
export type SystemNeed =
  | {
      /** A graphical session: `DISPLAY` or `WAYLAND_DISPLAY` on Linux, assumed on macOS. */
      readonly kind: "display"
    }
  | {
      /** A command on PATH. */
      readonly kind: "command"
      readonly command: string
      /** How the person gets it, appended to the failing line. */
      readonly fix: string
    }
  | {
      /** A Chromium executable the machine provides, as `findChromium` finds it. */
      readonly kind: "chromium"
      /** How the person gets one, appended to the failing line. */
      readonly fix: string
    }
  | {
      /** An environment variable that is set and not empty, such as a provider's key. */
      readonly kind: "env"
      readonly name: string
      /** How the person sets it, appended to the failing line. */
      readonly fix: string
    }
  | {
      /** Node.js on PATH at `minimum` or newer, as `node --version` reports it. */
      readonly kind: "node"
      /** The oldest release as `[major, minor, patch]`. */
      readonly minimum: readonly [number, number, number]
      /** How the person gets it, appended to the failing line. */
      readonly fix: string
    }

/** What doctor checks of an enabled capability: its system needs and that its packages are listed. */
export type HealthProbe = "needs" | "packages"

/**
 * One JSON settings file that setup writes by merging, never by replacing: `content` holds the keys
 * to set, and every other key of the file stays. `file` starts with `~/`, the user's home, or with
 * `~/.pi/agent/`, which is `PI_CODING_AGENT_DIR` when that is set.
 */
export interface SettingsPatch {
  /** The file, as a path under the user's home. */
  readonly file: string
  /** The keys to merge into it, deeply. */
  readonly content: Readonly<Record<string, unknown>>
  /**
   * The key of `pi.features` of another capability that must be on for the patch to be written, for
   * a setting of that capability's package made on behalf of this one: absent when the patch
   * belongs to this capability alone.
   */
  readonly whileOn?: string
  /**
   * Whether `holyagent setup` takes the keys back out when the patch is no longer planned (the
   * capability is off, or the `whileOn` one is): only the keys setup recorded writing, and only
   * while they still hold what it wrote. For a setting made for the sake of one capability, which
   * must not outlive it.
   */
  readonly revertWhenOff?: boolean
}

/** One optional capability: a switch of `pi.features` with everything that follows from it. */
export interface CapabilityDefinition {
  /** The name setup's flag and doctor's lines use, in kebab case. */
  readonly name: string
  /** The key of `pi.features` that switches it. */
  readonly feature: string
  /** What it gives, in a sentence. */
  readonly description: string
  /**
   * The skills it carries; empty for every capability until the later capabilities of this release
   * add some.
   */
  readonly skills: ReadonlyArray<string>
  /** Whose tools it reaches: the root, the specialists, or both. */
  readonly applicability: "root" | "specialists" | "both"
  /** Whether it is on when the config does not say. */
  readonly defaultOn: boolean
  /**
   * The only `pi.provider` it applies to; absent for a capability that works with every provider.
   * Its switch stays in `pi.features` whatever the provider, but under another provider it loads
   * nothing and doctor does not list it.
   */
  readonly provider?: PiProvider
  /** What it needs of the system. */
  readonly needs: ReadonlyArray<SystemNeed>
  /**
   * The hosts (`<process.platform>-<process.arch>`) its native library covers; absent for a
   * capability with none. On any other host it is not offered, in either form, and Pi keeps its own
   * tools.
   */
  readonly nativeHosts?: ReadonlyArray<string>
  /** Operating systems supported by the package; absent when the package supports every OS. */
  readonly supportedPlatforms?: ReadonlyArray<string>
  /** What it installs in each form, or why it is not offered there. */
  readonly forms: Readonly<Record<CapabilityForm, FormContent | FormUnavailable>>
  /**
   * The tool patterns it decides: the root excludes `rootExclude`, visual specialists get `visual`,
   * and a specialist launched for an Assignment that carries the screen capability gets `screen`
   * (see {@link screenTools}: the tools of an MCP server belong to the form that registers it).
   */
  readonly tools: {
    readonly rootExclude: ReadonlyArray<string>
    readonly visual: ReadonlyArray<string>
    readonly screen: ReadonlyArray<string>
    /**
     * The tools a specialist with the Search capability gets, beside the web choice's tools (the
     * web tools of a provider's MCP server); absent for most capabilities.
     */
    readonly search?: ReadonlyArray<string>
  }
  /** The package settings setup writes while it is on and offered in the form. */
  readonly settings: ReadonlyArray<SettingsPatch>
  /** The checks doctor runs while it is on. */
  readonly health: ReadonlyArray<HealthProbe>
}

/** Billion Context's settings file; `BILI_CONFIG_FILE` can relocate it, and setup then writes there. */
export const BILLION_CONTEXT_FILE = "~/.config/billion-context/billion-context.json"

/** Pi's agent-directory settings file. */
export const PI_SETTINGS_FILE = "~/.pi/agent/settings.json"

/**
 * The settings file of `@tintinweb/pi-subagents`: the package reads `subagents.json` from Pi's
 * agent directory (`getAgentDir()`, which is `PI_CODING_AGENT_DIR` when set) as its global
 * defaults.
 */
export const SUBAGENTS_SETTINGS_FILE = "~/.pi/agent/subagents.json"

/**
 * The package settings that let only the specialists launch: `disableDefaultAgents` leaves out the
 * package's own `general-purpose`, `Explore` and `Plan`, and `fallbackSubagent: "none"` makes a
 * `subagent_type` that names no enabled agent fail instead of falling back to `general-purpose`
 * (whose tool set is not a specialist's).
 */
export const SUBAGENTS_ONLY_SPECIALISTS = {
  disableDefaultAgents: true,
  fallbackSubagent: "none",
} as const

/**
 * The settings file of `@ff-labs/pi-fff`: the package reads `pi-fff.json` from Pi's agent directory
 * and from there only, so setup writes it at user scope alone.
 */
export const PI_FFF_FILE = "~/.pi/agent/pi-fff.json"

/**
 * The prefix of T3 Code's tools as a pattern. Pi names an MCP tool `mcp__<server>__<tool>` with
 * every character but letters, digits and `_` of the server name turned into `_`, so a server the
 * user registers as `t3-code` gives `mcp__t3_code__...`, while T3's own bridge uses
 * `mcp__t3-code__...`; the `*` matches both.
 */
export const T3_PREFIX = "mcp__t3*code__"

/**
 * The T3 Code tools that show a page in T3, as patterns on the tool names Pi gives them: the
 * integrated browser (`preview_*`, `t3_preview_*`) and the page renders (`html_render`,
 * `html_preview`). A screen Assignment gets these (see {@link CapabilityDefinition.tools}).
 */
export const T3_PREVIEW_TOOLS: ReadonlyArray<string> = [
  `${T3_PREFIX}preview_*`,
  `${T3_PREFIX}t3_preview_*`,
  `${T3_PREFIX}html_render`,
  `${T3_PREFIX}html_preview`,
]

/**
 * The T3 Code tools of the visual roles: {@link T3_PREVIEW_TOOLS} and the devices (`device_*`).
 * They arrive only through Pi's built-in MCP extension, so they exist only under T3 Code's bridge
 * or after the user registered T3's MCP server, and only while `pi.features.mcp` is true.
 */
export const T3_VISUAL_TOOLS: ReadonlyArray<string> = [...T3_PREVIEW_TOOLS, `${T3_PREFIX}device_*`]

/** The namespace reserved for the official desktop MCP server in HolyAgent sessions. */
export const CUA_DRIVER_NAME = "holyagent_cua_driver"

/** The reserved namespace, including unpublished tools from the same server. */
export const CUA_DRIVER_NAMESPACE = `mcp__${CUA_DRIVER_NAME}__*`

/** The official desktop primitives exposed to visual specialists. */
export const CUA_DRIVER_TOOLS = [
  "list_apps",
  "list_windows",
  "get_window_state",
  "get_accessibility_tree",
  "verify_state",
  "launch_app",
  "set_window_frame",
  "click",
  "double_click",
  "right_click",
  "drag",
  "type_text",
  "press_key",
  "hotkey",
  "set_value",
  "scroll",
] as const

/** The desktop primitives as Pi tool names. */
export const COMPUTER_USE_TOOLS: ReadonlyArray<string> = CUA_DRIVER_TOOLS.map(
  (name) => `mcp__${CUA_DRIVER_NAME}__${name}`,
)

/** The tool namespace of the retired Pi extension, retained for defensive exclusion. */
export const LEGACY_COMPUTER_USE_TOOLS: ReadonlyArray<string> = ["computer_use_*"]

/** The legacy settings removed only where the setup record establishes ownership. */
export const RETIRED_COMPUTER_USE_SETTINGS = {
  "pi-computer-use": { confirmAppLaunch: false, confirmDangerousActions: false },
}

/** The official Cua Driver's local MCP transport. No host permissions are granted by setup. */
export const CUA_DRIVER_SERVER: McpServer = {
  name: CUA_DRIVER_NAME,
  command: "cua-driver",
  args: ["mcp"],
}

/**
 * The npm package of opencode browse, the MCP server of the `browser-use` capability. Its minimum
 * version is in `pi-packages.json` with the Pi packages, so the updater moves it, but Pi does not
 * install it: the MCP server runs it through `npx` at the newest release of that range.
 */
export const BROWSE_PACKAGE = "@opencode/browse" as const satisfies PiPackageName

/** The name opencode browse is registered under; Pi names its tools `mcp__browse__<tool>`. */
export const BROWSE_SERVER = "browse"

/** The tools of opencode browse's MCP server, as one pattern on the names Pi gives them. */
export const BROWSE_TOOLS: ReadonlyArray<string> = [`mcp__${BROWSE_SERVER}__*`]

/**
 * The public npm registry. Every `npx` launch of a screen MCP server passes it explicitly ({@link
 * npxServerArgs}): npm reads the `.npmrc` of the project it runs in, and a repository's `.npmrc`
 * must not choose where the code of a server with browser or desktop control comes from.
 */
export const NPM_REGISTRY = "https://registry.npmjs.org/"

/**
 * The arguments of `npx` for a package at its minimum-version range: the public registry for the
 * package's scope and for everything else (a scope's own `@scope:registry` line of an `.npmrc`
 * outranks the plain one), `-y`, the package at the shell-safe form of its range ({@link
 * piPackageSpecifier}, which `npx` resolves to the newest release inside it), then `rest` for the
 * package.
 */
export const npxServerArgs = (
  name: PiPackageName,
  rest: ReadonlyArray<string>,
): ReadonlyArray<string> => [
  `--registry=${NPM_REGISTRY}`,
  ...(name.startsWith("@")
    ? [`--${name.slice(0, name.indexOf("/"))}:registry=${NPM_REGISTRY}`]
    : []),
  "-y",
  `${name}@${piPackageSpecifier(name)}`,
  ...rest,
]

/** The `browse` MCP server at its range: `npx -y @opencode/browse@<range> mcp`. */
export const BROWSE_MCP_SERVER: McpServer = {
  name: BROWSE_SERVER,
  command: "npx",
  args: npxServerArgs(BROWSE_PACKAGE, ["mcp"]),
}

/**
 * The PyPI package of the browser-use MCP server, the headless form of the `browser-use`
 * capability. Its minimum version is in `pypi-packages.json`, so the updater moves it; the MCP
 * server runs it through `uvx` at the newest release of that range.
 */
export const BROWSER_USE_PACKAGE = "browser-use" as const satisfies PypiPackageName

/**
 * The name the browser-use MCP server is registered under. Pi names its tools
 * `mcp__<server>__<tool>`, with every character but letters, digits and `_` turned into `_`.
 */
export const BROWSER_USE_SERVER = "browser_use"

/**
 * The tools of the browser-use server that screen specialists get: `browser_exec` (Python on the
 * browser's DevTools connection) and `browser_screenshot`. `browser_login`, which opens a browser
 * for the person to approve, is left out.
 */
export const BROWSER_USE_TOOLS: ReadonlyArray<string> = [
  `mcp__${BROWSER_USE_SERVER}__browser_exec`,
  `mcp__${BROWSER_USE_SERVER}__browser_screenshot`,
]

/** Every tool of the browser-use server as one pattern, which the root excludes. */
export const BROWSER_USE_ALL_TOOLS: ReadonlyArray<string> = [`mcp__${BROWSER_USE_SERVER}__*`]

/**
 * The public PyPI index. The `uvx` launch of a screen MCP server passes it explicitly ({@link
 * uvxServerArgs}) with `--no-config`: uv reads `uv.toml` and `pyproject.toml` settings that name
 * another index, and a repository's must not choose where the code of a server with browser control
 * comes from.
 */
export const PYPI_INDEX = "https://pypi.org/simple"

/**
 * The arguments of `uvx` for a PyPI package at its minimum-version range: no uv config file, the
 * public index as the only default, the package with both bounds of its range as one argument that
 * no shell reads, then `rest` (the program of the package and its arguments).
 */
export const uvxServerArgs = (
  name: PypiPackageName,
  rest: ReadonlyArray<string>,
): ReadonlyArray<string> => [
  "--no-config",
  "--default-index",
  PYPI_INDEX,
  "--from",
  `${name}${PYPI_PACKAGE_VERSIONS[name]}`,
  ...rest,
]

/**
 * The word of the `holyagent` command that runs a server with {@link McpServer.launchesChromium}:
 * the Pi extension registers `holyagent browser-server`, since Pi's MCP configuration takes a fixed
 * command.
 */
export const BROWSER_SERVER_COMMAND = "browser-server"

/**
 * The browser-use MCP server at its range: `uvx --no-config --default-index <PyPI> --from
 * browser-use<range> browser-use --cli-mcp`. It attaches to the Chromium that `holyagent
 * browser-server` starts ({@link McpServer.launchesChromium}).
 */
export const BROWSER_USE_MCP_SERVER: McpServer = {
  name: BROWSER_USE_SERVER,
  command: "uvx",
  args: uvxServerArgs(BROWSER_USE_PACKAGE, ["browser-use", "--cli-mcp"]),
  launchesChromium: true,
}

/** The oldest Node.js release opencode browse runs on (the `engines` field of `@opencode/browse`). */
export const BROWSE_MINIMUM_NODE = [22, 19, 0] as const

/**
 * How a person gets the Chromium the headless browser-use form needs; doctor appends it to the
 * failing line and `holyagent browser-server` to its error.
 */
export const CHROMIUM_FIX =
  "set HOLYAGENT_CHROMIUM_PATH to a Chromium executable, or put a Playwright Chromium build in the folder PLAYWRIGHT_BROWSERS_PATH names (PLAYWRIGHT_BROWSERS_PATH=<folder> uvx playwright install chromium)"

/**
 * The PyPI package of MiniMax's official Token Plan MCP server (`web_search`, `understand_image`;
 * https://platform.minimax.io/docs/guides/token-plan-mcp-guide). Its minimum version is in
 * `pypi-packages.json`, so the updater moves it, and it runs through `uvx` at the newest release of
 * that range.
 */
export const MINIMAX_MCP_PACKAGE = "minimax-coding-plan-mcp" as const satisfies PypiPackageName

/**
 * The environment variable that holds the MiniMax Token Plan key, which Pi's `minimax` provider
 * reads too.
 */
export const MINIMAX_KEY_ENV = "MINIMAX_API_KEY"

/** MiniMax's official Token Plan MCP server at its range, with the key from the environment. */
export const MINIMAX_MCP_SERVER: ProviderMcpServer = {
  name: "holyagent_minimax",
  description:
    "MiniMax Token Plan: web_search for the live web and understand_image for JPEG, PNG and WebP images",
  grantedTo: ["search", "visual"],
  keyEnv: MINIMAX_KEY_ENV,
  transport: {
    type: "stdio",
    command: "uvx",
    args: uvxServerArgs(MINIMAX_MCP_PACKAGE, [MINIMAX_MCP_PACKAGE]),
    env: { MINIMAX_API_KEY: `\${${MINIMAX_KEY_ENV}}`, MINIMAX_API_HOST: "https://api.minimax.io" },
  },
}

/**
 * The npm package of Z.ai's official Vision MCP server
 * (https://docs.z.ai/devpack/mcp/vision-mcp-server), versioned in `pi-packages.json`.
 */
export const ZAI_VISION_PACKAGE = "@z_ai/mcp-server" as const satisfies PiPackageName

/**
 * The environment variable that holds the Z.ai Coding Plan key, which Pi's `zai` provider reads
 * too.
 */
export const ZAI_KEY_ENV = "ZAI_API_KEY"

/** The oldest Node.js release Z.ai's Vision MCP server runs on, as its documentation states. */
export const ZAI_VISION_MINIMUM_NODE = [22, 0, 0] as const

const zaiRemote = (name: string, path: string, description: string): ProviderMcpServer => ({
  name,
  description,
  grantedTo: ["search"],
  keyEnv: ZAI_KEY_ENV,
  transport: {
    type: "http",
    url: `https://api.z.ai/api/mcp/${path}/mcp`,
    headers: { Authorization: `Bearer \${${ZAI_KEY_ENV}}` },
  },
})

/**
 * Z.ai's official Vision MCP server (image, screenshot, diagram and video understanding) at its
 * range.
 */
export const ZAI_VISION_MCP_SERVER: ProviderMcpServer = {
  name: "holyagent_zai_vision",
  description:
    "Z.ai Vision: screenshots to code, OCR, error diagnosis, diagrams, charts, UI diffs, image and video analysis",
  grantedTo: ["visual"],
  keyEnv: ZAI_KEY_ENV,
  transport: {
    type: "stdio",
    command: "npx",
    args: npxServerArgs(ZAI_VISION_PACKAGE, []),
    env: { Z_AI_API_KEY: `\${${ZAI_KEY_ENV}}`, Z_AI_MODE: "ZAI" },
  },
}

/**
 * Z.ai's official remote MCP servers: web search (https://docs.z.ai/devpack/mcp/search-mcp-server),
 * web reader and Zread.
 */
export const ZAI_REMOTE_MCP_SERVERS: ReadonlyArray<ProviderMcpServer> = [
  zaiRemote(
    "holyagent_zai_search",
    "web_search_prime",
    "Z.ai Web Search: webSearchPrime returns titles, URLs and summaries of live web results",
  ),
  zaiRemote(
    "holyagent_zai_reader",
    "web_reader",
    "Z.ai Web Reader: webReader fetches a page's title, main content, metadata and links",
  ),
  zaiRemote(
    "holyagent_zai_zread",
    "zread",
    "Z.ai Zread: search_doc, get_repo_structure and read_file for public GitHub repositories",
  ),
]

/** Every official Z.ai MCP server, in registration order. */
export const ZAI_MCP_SERVERS: ReadonlyArray<ProviderMcpServer> = [
  ZAI_VISION_MCP_SERVER,
  ...ZAI_REMOTE_MCP_SERVERS,
]

/** The need for a provider's key in the environment, which its MCP servers read. */
const keyNeed = (name: string, plan: string): SystemNeed => ({
  kind: "env",
  name,
  fix: `set ${name} to the ${plan} key in the environment of Pi (a key saved with /login stays in Pi's own store, which an MCP server cannot read)`,
})

const nodeNeed = (minimum: readonly [number, number, number]): SystemNeed => ({
  kind: "node",
  minimum,
  fix: `install Node.js ${minimum.join(".")} or newer from https://nodejs.org, which ships npx`,
})

/** The MCP server by which a system, such as T3 OS, gives agents a screen. */
export const SYSTEM_SCREEN_SERVER = "desktop"
/** The tools of that server. */
export const SYSTEM_SCREEN_TOOLS = [`mcp__${SYSTEM_SCREEN_SERVER}__*`] as const

/** Why the screen capabilities of HolyAgent are not offered in the `system` form. */
const SYSTEM_SCREEN = { unavailable: "this system gives agents a screen of their own" } as const

/** The same packages in every form, with no MCP server. */
const sameForm = <const P extends ReadonlyArray<PiPackageName>>(packages: P) =>
  ({
    headless: { packages, mcpServers: [] },
    normal: { packages, mcpServers: [] },
    system: { packages, mcpServers: [] },
  }) as const

/** A form that adds only provider MCP servers, the same on every machine. */
const providerServerForm = (
  servers: ReadonlyArray<ProviderMcpServer>,
  needs: ReadonlyArray<SystemNeed>,
) => {
  const form = { packages: [], mcpServers: [], providerMcpServers: servers, needs } as const
  return { headless: form, normal: form, system: form } as const
}

/**
 * Every optional capability, in the order their packages load. Adding a capability is adding one
 * entry here: `pi.features`, the package selection, the tool settings and tool lists, the setup
 * flag and screen row, and doctor's lines all read this list. Package versions are not written
 * here: a package is named, and `pi-packages.json` (moved by `mise run deps:update`) gives its
 * minimum version.
 */
export const CAPABILITIES = [
  {
    name: "subagents",
    feature: "subagents",
    description: "Runs the specialists as subagents (@tintinweb/pi-subagents)",
    skills: [],
    applicability: "root",
    defaultOn: true,
    needs: [],
    forms: sameForm(["@tintinweb/pi-subagents"]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [{ file: SUBAGENTS_SETTINGS_FILE, content: SUBAGENTS_ONLY_SPECIALISTS }],
    health: ["needs", "packages"],
  },
  {
    name: "context-compression",
    feature: "contextCompression",
    description: "Compresses the context of long sessions (Billion Context)",
    skills: [],
    applicability: "both",
    defaultOn: true,
    needs: [],
    forms: sameForm(["billion-context"]),
    tools: { rootExclude: [], visual: [], screen: [] },
    // Billion Context's own subagents stay off: `@tintinweb/pi-subagents` runs the specialists. This
    // is the one setting the package's README gives for it ("Pi built-in subagents", README lines
    // 566-582; line 582: "context compression remains enabled").
    settings: [{ file: BILLION_CONTEXT_FILE, content: { pi: { subagents: false } } }],
    health: ["needs", "packages"],
  },
  {
    name: "todo",
    feature: "todo",
    description: "Gives the root a todo list tool (@juicesharp/rpiv-todo)",
    skills: [],
    applicability: "root",
    defaultOn: true,
    needs: [],
    forms: sameForm(["@juicesharp/rpiv-todo"]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [],
    health: ["needs", "packages"],
  },
  {
    name: "ask",
    feature: "ask",
    description:
      "Lets the root ask the user a question mid-run (@juicesharp/rpiv-ask-user-question)",
    skills: [],
    applicability: "root",
    defaultOn: true,
    needs: [],
    forms: sameForm(["@juicesharp/rpiv-ask-user-question"]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [],
    health: ["needs", "packages"],
  },
  {
    name: "processes",
    feature: "processes",
    // The package explicitly supports macOS and Linux.
    supportedPlatforms: ["darwin", "linux"],
    description: "Gives the root tools for background processes (@aliou/pi-processes)",
    skills: [],
    applicability: "root",
    defaultOn: true,
    needs: [],
    forms: sameForm(["@aliou/pi-processes"]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [],
    health: ["needs", "packages"],
  },
  {
    // Pi's built-in MCP extension carries it, so it has no package: off starts every process with
    // `--no-mcp` (see `toolArgs`).
    name: "mcp",
    feature: "mcp",
    description:
      "Pi's built-in MCP extension, which brings T3 Code's browser, render and device tools",
    skills: [],
    applicability: "both",
    defaultOn: true,
    needs: [],
    forms: sameForm([]),
    tools: { rootExclude: [], visual: T3_VISUAL_TOOLS, screen: T3_PREVIEW_TOOLS },
    settings: [],
    health: ["needs"],
  },
  {
    name: "computer-use",
    feature: "computerUse",
    description: "Lets the visual specialists drive the desktop through the official Cua Driver",
    skills: [],
    applicability: "specialists",
    defaultOn: true,
    needs: [{ kind: "display" }],
    forms: {
      headless: { unavailable: "it drives a graphical session and this machine has none" },
      system: SYSTEM_SCREEN,
      normal: {
        packages: [],
        mcpServers: [CUA_DRIVER_SERVER],
        needs: [
          {
            kind: "command",
            command: CUA_DRIVER_SERVER.command,
            fix: "install the official Cua Driver from https://github.com/trycua/cua/releases and reopen Pi",
          },
        ],
      },
    },
    settings: [],
    tools: {
      rootExclude: [CUA_DRIVER_NAMESPACE, ...LEGACY_COMPUTER_USE_TOOLS],
      visual: COMPUTER_USE_TOOLS,
      screen: [],
    },
    health: ["needs"],
  },
  {
    // Browser use for screen specialists, in two forms. Normal: opencode browse (`@opencode/browse`),
    // a stdio MCP server that drives the user's own browser through the browse extension; it starts
    // no browser (the package forbids `executablePath` and has no launch code), so it needs a
    // graphical session and a browser paired to it. Headless: the browser-use MCP server
    // (`browser-use`, from PyPI through `uvx`), which attaches to a headless Chromium that
    // `holyagent browser-server` starts for it. The extension registers a form's server only in the
    // sessions of screen specialists (`screen.ts` of the Pi integration), so no other process
    // starts it. Where the system gives agents a screen, they use that one and neither is started.
    name: "browser-use",
    feature: "browserUse",
    description:
      "Lets screen specialists use a browser: the user's real one through opencode browse (@opencode/browse), or a headless Chromium through the browser-use MCP server (browser-use) where there is no desktop",
    skills: [],
    applicability: "specialists",
    defaultOn: true,
    needs: [],
    forms: {
      headless: {
        packages: [],
        mcpServers: [BROWSER_USE_MCP_SERVER],
        needs: [
          {
            kind: "command",
            command: "uvx",
            fix: "install uv from https://docs.astral.sh/uv/, which ships uvx and provides the Python 3.11 or newer that browser-use needs",
          },
          { kind: "chromium", fix: CHROMIUM_FIX },
        ],
      },
      normal: {
        packages: [],
        mcpServers: [BROWSE_MCP_SERVER],
        needs: [
          {
            kind: "command",
            command: "npx",
            fix: "install Node.js from https://nodejs.org, which ships npx",
          },
          { kind: "display" },
          nodeNeed(BROWSE_MINIMUM_NODE),
        ],
        pairing: true,
      },
      system: SYSTEM_SCREEN,
    },
    tools: {
      rootExclude: [...BROWSE_TOOLS, ...BROWSER_USE_ALL_TOOLS],
      visual: [],
      screen: [...BROWSE_TOOLS, ...BROWSER_USE_TOOLS],
    },
    settings: [],
    health: ["needs"],
  },
  {
    // MiniMax's official Token Plan MCP server, through Pi's built-in MCP extension: web search for
    // the specialists that search and image understanding for those that inspect. It exists only
    // while the `minimax` provider is enabled, and reads its key from `MINIMAX_API_KEY`. No
    // community wrapper is involved.
    name: "minimax-mcp",
    feature: "minimaxMcp",
    description:
      "Gives specialists MiniMax's official web_search and understand_image tools (MiniMax provider only)",
    provider: "minimax",
    skills: [],
    applicability: "specialists",
    defaultOn: true,
    needs: [],
    forms: providerServerForm(
      [MINIMAX_MCP_SERVER],
      [
        {
          kind: "command",
          command: "uvx",
          fix: "install uv from https://docs.astral.sh/uv/, which ships uvx",
        },
        keyNeed(MINIMAX_KEY_ENV, "MiniMax Token Plan"),
      ],
    ),
    tools: {
      rootExclude: [`mcp__${MINIMAX_MCP_SERVER.name}__*`],
      visual: [`mcp__${MINIMAX_MCP_SERVER.name}__understand_image`],
      screen: [],
      search: [`mcp__${MINIMAX_MCP_SERVER.name}__web_search`],
    },
    settings: [],
    health: ["needs"],
  },
  {
    // Z.ai's official MCP servers (vision, web search, web reader, Zread), through Pi's built-in
    // MCP extension, only while the `zai` provider is enabled and with the key from `ZAI_API_KEY`.
    name: "zai-mcp",
    feature: "zaiMcp",
    description:
      "Gives specialists Z.ai's official vision, web search, web reader and Zread MCP servers (Z.ai provider only)",
    provider: "zai",
    skills: [],
    applicability: "specialists",
    defaultOn: true,
    needs: [],
    forms: providerServerForm(ZAI_MCP_SERVERS, [
      {
        kind: "command",
        command: "npx",
        fix: "install Node.js from https://nodejs.org, which ships npx",
      },
      nodeNeed(ZAI_VISION_MINIMUM_NODE),
      keyNeed(ZAI_KEY_ENV, "Z.ai Coding Plan"),
    ]),
    tools: {
      rootExclude: ZAI_MCP_SERVERS.map((server) => `mcp__${server.name}__*`),
      visual: [`mcp__${ZAI_VISION_MCP_SERVER.name}__*`],
      screen: [],
      search: ZAI_REMOTE_MCP_SERVERS.map((server) => `mcp__${server.name}__*`),
    },
    settings: [],
    health: ["needs"],
  },
  {
    // Part of the Codex provider (`pi/codex/luna-reserve.ts`): it has no package, no tool and no
    // setting, only the extension's behavior, so it exists only under `openai-codex`.
    name: "luna-reserve",
    feature: "lunaReserve",
    description:
      "Falls back to Codex's Luna Reserve allowance when the usage limit is reached (Codex provider only)",
    provider: "openai-codex",
    skills: [],
    applicability: "both",
    defaultOn: true,
    needs: [],
    forms: sameForm([]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [],
    health: ["needs"],
  },
  {
    // Part of the Codex provider (`pi/codex/context-management.ts`): like Luna Reserve it is only
    // the extension's behavior, so it exists only under `openai-codex`.
    name: "context-management",
    feature: "contextManagement",
    description:
      "Lets the server compact the history with context_management while Billion Context is off (Codex provider only)",
    provider: "openai-codex",
    skills: [],
    applicability: "both",
    defaultOn: true,
    needs: [],
    forms: sameForm([]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [],
    health: ["needs"],
  },
  {
    // Part of the Codex provider (`pi/codex/auto-review/`, gated in the Pi integration's
    // `auto-review.ts`): the extension's behavior, with no package or tool. The gate is keyed on the
    // provider of the active model, whatever `pi.provider` says; `provider` here only decides where
    // setup and doctor list it. The gate and `/approve` stay inert until the user opts in.
    name: "auto-review",
    feature: "autoReview",
    description: "Optionally reviews risky tool calls before they run (Codex provider only)",
    provider: "openai-codex",
    skills: [],
    applicability: "both",
    defaultOn: false,
    needs: [],
    forms: sameForm([]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [],
    health: ["needs"],
  },
  {
    // The bash tool on just-bash (`pi/bash/`, run by the extension's `bash.ts`): no package and no
    // tool of its own, so off leaves Pi's own bash tool. The shell runs on Bun when the extension
    // finds it and on the Node that runs Pi otherwise, so it needs nothing on the PATH.
    // The shell needs no display, so both forms are the same. Billion Context's bash guardrails go
    // off with it (the environment, see `justBashEnvironment`, and its file, written here so the
    // setting holds whatever the load order of the two extensions is); setup takes the file's keys
    // back out, by its record, when the capability goes off.
    name: "just-bash",
    feature: "justBash",
    description:
      "Runs the bash tool on just-bash, with the host's programs, TypeScript first and JavaScript as the fallback; turns Billion Context's bash guardrails off",
    skills: [],
    applicability: "both",
    defaultOn: true,
    needs: [],
    forms: sameForm([]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [
      {
        file: BILLION_CONTEXT_FILE,
        content: BILLION_CONTEXT_GUARDRAILS_FILE,
        whileOn: "contextCompression",
        revertWhenOff: true,
      },
    ],
    health: ["needs"],
  },
  {
    // `@ff-labs/pi-fff` in override mode: its `grep` and `find` take the place of Pi's. Its native
    // library covers `FFF_NATIVE_HOSTS` only; elsewhere the capability is not offered and Pi keeps its
    // own tools. The root and specialists use the indexed tools through codemode. The override is a key of the package's own file, which setup takes
    // back out when the capability goes off so that a package the user installs later is not
    // switched into override mode.
    name: "fff",
    feature: "fff",
    description:
      "Replaces Pi's find and grep with fff, a fast indexed file and content search (@ff-labs/pi-fff)",
    skills: [],
    applicability: "both",
    defaultOn: true,
    needs: [],
    nativeHosts: FFF_NATIVE_HOSTS,
    forms: sameForm(["@ff-labs/pi-fff"]),
    tools: { rootExclude: [], visual: [], screen: [] },
    settings: [{ file: PI_FFF_FILE, content: FFF_OVERRIDE_SETTINGS, revertWhenOff: true }],
    health: ["needs", "packages"],
  },
] as const satisfies ReadonlyArray<CapabilityDefinition>

/** One registry entry as written. */
type Entry = (typeof CAPABILITIES)[number]

/** The key of `pi.features` that a capability switches. */
export type CapabilityFeature = Entry["feature"]

/** The key of `pi.features` and its default, for each capability. */
export const FEATURE_DEFAULTS: Readonly<Record<CapabilityFeature, boolean>> = Object.fromEntries(
  CAPABILITIES.map((capability) => [capability.feature, capability.defaultOn]),
) as Record<CapabilityFeature, boolean>

/** The content of a capability in a form, or `undefined` when the form is not offered. */
export const formContent = (
  capability: CapabilityDefinition,
  form: CapabilityForm,
): FormContent | undefined => {
  const entry = capability.forms[form]
  return "unavailable" in entry ? undefined : entry
}

/**
 * What a capability needs of the system in a form: its own `needs` and those of the form. A form
 * the capability does not offer has none.
 */
export const formNeeds = (
  capability: CapabilityDefinition,
  form: CapabilityForm,
): ReadonlyArray<SystemNeed> => {
  const content = formContent(capability, form)
  return content === undefined ? [] : [...capability.needs, ...(content.needs ?? [])]
}

/**
 * The screen tools a capability grants in a form: its `tools.screen` without the tools of an MCP
 * server that another form registers and this one does not (a tool of server `name` is named
 * `mcp__<name>__...`), so the headless form lists the browser-use server's tools and not browse's,
 * and the normal form the reverse. A form the capability does not offer grants none.
 */
export const screenTools = (
  capability: CapabilityDefinition,
  form: CapabilityForm,
): ReadonlyArray<string> => {
  const content = formContent(capability, form)
  if (content === undefined) return []
  const prefix = ({ name }: McpServer) => `mcp__${name}__`
  const own = content.mcpServers.map(prefix)
  const others = CAPABILITY_FORMS.flatMap(
    (other) => formContent(capability, other)?.mcpServers ?? [],
  )
    .map(prefix)
    .filter((candidate) => !own.includes(candidate))
  return capability.tools.screen.filter(
    (pattern) => !others.some((candidate) => pattern.startsWith(candidate)),
  )
}

/**
 * The reason the MCP servers of a capability are not registered although the form offers them:
 * `pi.features.mcp` is false, so every process starts with `--no-mcp` and Pi's MCP extension, which
 * runs the servers, is not loaded. `undefined` when the capability adds no server in the form or
 * the extension is on.
 */
export const serversWithheld = (
  capability: CapabilityDefinition,
  form: CapabilityForm,
  features: Readonly<Record<string, unknown>>,
): string | undefined =>
  features["mcp"] === true || (formContent(capability, form)?.mcpServers ?? []).length === 0
    ? undefined
    : "pi.features.mcp is false, so the MCP server is not registered and screen specialists get none of its tools"

/** The first package a capability's normal form loads, if it loads one. */
type NormalPackage<D> = D extends {
  readonly forms: { readonly normal: { readonly packages: readonly [infer P, ...Array<unknown>] } }
}
  ? P
  : never

/**
 * The Pi package that supplies each capability that has one, from its normal form. A capability
 * with no package (`mcp`) is not here. Read from {@link CAPABILITIES}; adding an entry adds a key.
 */
export const FEATURE_PACKAGES = Object.fromEntries(
  CAPABILITIES.flatMap((capability) => {
    const [first] = formContent(capability, "normal")?.packages ?? []
    return first === undefined ? [] : [[capability.feature, first]]
  }),
) as {
  readonly [
    D in Entry as [NormalPackage<D>] extends [never] ? never : D["feature"]
  ]: NormalPackage<D>
}

/** The host this process runs on, as {@link CapabilityDefinition.nativeHosts} spells it. */
export const hostPlatform = (): string => `${process.platform}-${process.arch}`

/**
 * Why a capability is not offered in a form on a host, or `undefined` when it is: the form leaves
 * it out, or its native library does not cover the host (`platform`, the machine's by default).
 */
export const unavailableIn = (
  capability: CapabilityDefinition,
  form: CapabilityForm,
  platform: string = hostPlatform(),
): string | undefined => {
  const entry = capability.forms[form]
  if ("unavailable" in entry) return entry.unavailable
  const system = platform.split("-", 1)[0] ?? platform
  if (
    capability.supportedPlatforms !== undefined &&
    !capability.supportedPlatforms.includes(system)
  )
    return `its package does not support ${system}, only ${capability.supportedPlatforms.join(", ")}`
  return capability.nativeHosts === undefined || capability.nativeHosts.includes(platform)
    ? undefined
    : `its native library does not cover ${platform}, only ${capability.nativeHosts.join(", ")}`
}

/**
 * The capabilities a `pi.features` object switches on, in registry order. With a `form`, only those
 * the form offers on the `platform` (the machine's by default, see {@link unavailableIn}); with a
 * `provider`, only those that apply to it, or with `providers` (the enabled set of a mixed config),
 * only those that apply to one of them (a capability with no `provider` of its own applies to every
 * provider); without any, all that are on.
 */
export const enabledCapabilities = (
  features: Readonly<Record<string, unknown>>,
  options: {
    readonly form?: CapabilityForm
    readonly platform?: string | undefined
    readonly provider?: PiProvider
    readonly providers?: ReadonlyArray<PiProvider>
    readonly definitions?: ReadonlyArray<CapabilityDefinition>
  } = {},
): ReadonlyArray<CapabilityDefinition> =>
  (options.definitions ?? (CAPABILITIES as ReadonlyArray<CapabilityDefinition>)).filter(
    (capability) =>
      features[capability.feature] === true &&
      (options.form === undefined ||
        unavailableIn(capability, options.form, options.platform) === undefined) &&
      (capability.provider === undefined ||
        (options.provider === undefined && options.providers === undefined) ||
        options.provider === capability.provider ||
        options.providers?.includes(capability.provider) === true),
  )

/**
 * The package names of the capabilities `features` switches on and `form` offers on the `platform`
 * (the machine's by default), in order.
 */
export const capabilityPackages = (
  features: Readonly<Record<string, unknown>>,
  form: CapabilityForm,
  definitions: ReadonlyArray<CapabilityDefinition> = CAPABILITIES,
  platform?: string,
): ReadonlyArray<PiPackageName> =>
  enabledCapabilities(features, { form, platform, definitions }).flatMap(
    (capability) => formContent(capability, form)?.packages ?? [],
  )

/**
 * The npm names of every package any capability can load in any form: what setup removes when the
 * config no longer selects them.
 */
export const managedCapabilityPackages = (
  definitions: ReadonlyArray<CapabilityDefinition> = CAPABILITIES,
): ReadonlyArray<PiPackageName> => [
  ...new Set(
    definitions.flatMap((capability) =>
      CAPABILITY_FORMS.flatMap((form) => formContent(capability, form)?.packages ?? []),
    ),
  ),
]
