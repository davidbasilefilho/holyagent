import { expect, test } from "bun:test"
import { chmod, lstat, mkdir, readFile, stat, symlink } from "node:fs/promises"
import { join } from "node:path"

import { SETTINGS } from "../../../pkg/core/src/config/settings.ts"
import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { both, type Call, call, commandOf, handed, inProjects, make, root, start } from "./calls.ts"

// The settings of the person and the project, as the command line reads and changes them.
inProjects(await cliBundle("agent"))

const USER = "../home/.holyagent/config.json"
const PROJECT = ".holyagent/config.json"
const YES = "--user-answer 'Yes, do it'"
const json = (value: unknown) => JSON.stringify(value)
const set = (key: string, value: string, more = "") =>
  call(`settings set ${key} '${value}' ${more} ${YES}`)

test("the settings, their help and what each of them is", () =>
  both([
    call("settings"),
    call("settings help"),
    call("settings list"),
    call("settings ls --no-tui"),
    call("settings list pi.routes"),
    ...["general", "telemetry", "claude", "pi", "t3", "council.members", "pi.features"].map(
      (prefix) => call(`settings list ${prefix}`),
    ),
    ...["pi", "codex", "agy"].map((name) => call(`settings list --integration ${name}`)),
    ...SETTINGS.filter(({ path }) => !path.startsWith("pi.routes.Reviewer")).map(({ path }) =>
      call(`settings get ${path}`),
    ),
    ...[
      "settings help more",
      "settings list nothing",
      "settings list --integration vim",
      "settings get",
      "settings get pi.routes",
      "settings get telemetry.enabled",
      "settings --help",
      "settings show",
    ].map((line) => handed(line)),
  ]))

test("which file counts", () => {
  const files = {
    [USER]: json({
      telemetry: { enable: false, syncInterval: 60, machineName: "desk 1" },
      claude: { telemetry: { enable: true } },
      codex: { telemetry: { autosync: true } },
      pi: { enable: false, features: { web: false, computerUse: false, todo: false } },
      vcs: { allowWords: ["a", "b c"] },
      council: { enable: true, members: [{ integration: "codex", roles: ["review"] }] },
      t3: { plans: { claude: 100, agy: 20.5 } },
    }),
    [PROJECT]: json({
      telemetry: { enable: true },
      claude: { enable: false, telemetry: { enable: false } },
      pi: {
        enable: true,
        features: { web: "pi-web-kit", computerUse: false, todo: true, autoReview: true },
        codemode: { maxWorkers: 8 },
      },
      vcs: { allowWords: [], stateMode: "local" },
      leftovers: { enable: false },
    }),
  }
  return both([
    call("settings list", { files }),
    ...["claude", "pi", "codex", "agy"].map((name) => call(`settings list --integration ${name}`)),
    ...["telemetry.enable", "telemetry.autosync", "claude.telemetry.enable", "pi.enable"].flatMap(
      (key) => [call(`settings get ${key}`), call(`settings get ${key} --integration codex`)],
    ),
    ...["pi.features.web", "pi.features.computerUse", "vcs.allowWords", "t3.plans"].map((key) =>
      call(`settings get ${key}`, { cwd: "src" }),
    ),
    call("settings list", { env: { HOLYAGENT_HOME: "/nowhere/at/all" } }),
  ])
})

test("a change of a setting, and of one the file does not hold", () =>
  both([
    call(`settings unset vcs.allowWords ${YES}`),
    set("telemetry.syncInterval", "60"),
    set("telemetry.syncInterval", " 60 "),
    set("telemetry.enable", "off"),
    set("telemetry.enable", "TRUE"),
    set("vcs.allowWords", "a, b c ,d"),
    set("vcs.allowWords", '["x", "é\\n"]'),
    set("vcs.allowWords", ""),
    set("pi.features.web", "no"),
    set("pi.features.web", "provider"),
    set("pi.codemode.maxWorkers", "16"),
    set("pi.codemode.maxWorkers", "3", "--scope project"),
    set("pi.codemode.maxWorkers", "2"),
    set("pi.providers", "zai,minimax"),
    set("pi.autoReview.policy", "Be strict.\n- $HOME stays."),
    set("t3.plans", '{"claude": 1e2, "agy": 20.50}'),
    set(
      "council.members",
      '[{"integration":"pi","roles":["opine","review"]},{"integration":"claude"}]',
    ),
    set("council.members", "[]"),
    set("releaseChannel", "0.5.1-dev.20261212.ab12cd3"),
    set("releaseChannel", "next"),
    set("telemetry.machineName", "Desk 1.b_c-d"),
    set("vcs.stateMode", "local", "--scope project"),
    set("intents.requireShip", "yes", "--scope project"),
    call(`settings unset intents.requireShip --scope project ${YES}`),
    call(`settings unset vcs.stateMode ${YES}`),
    call(`settings unset pi.codemode.maxWorkers ${YES}`),
    call(`settings unset pi.features.web ${YES}`),
    call(`settings unset t3.plans ${YES}`),
    call(`settings unset leftovers.enable ${YES}`),
  ]))

test("a change that is refused, and one that does more than write", () => {
  const no = (line: string, files?: Call["files"]) =>
    handed(`${line} ${YES}`, files === undefined ? {} : { files })
  return both([
    handed("settings set telemetry.enable false"),
    handed("settings set telemetry.enable false --user-answer ' '"),
    ...[
      "telemetry.enable maybe",
      "pi.autoReview.policy '- Be strict.'",
      "telemetry.syncInterval 7",
      "telemetry.syncInterval 1.5",
      "telemetry.machineName sk-abc",
      "telemetry.machineName abcdefghijklmnopqrstuvwx",
      "telemetry.machineName 'a/b'",
      "pi.codemode.maxWorkers 17",
      "pi.codemode.maxWorkers 0",
      "pi.providers ''",
      "pi.providers zai,vim",
      "pi.provider vim",
      "releaseChannel ^0.5.0",
      "releaseChannel 0.05.0",
      "releaseChannel '0.5.0 && x'",
      "releaseChannel 0.5.0-a..b",
      "t3.plans '{\"claude\": 0}'",
      "t3.plans '[1]'",
      'council.members \'[{"integration":"agy"}]\'',
      'council.members \'[{"integration":"pi"},{"integration":"pi"}]\'',
      'council.members \'[{"integration":"pi","roles":[]}]\'',
      'council.members \'[{"integration":"pi","roles":["review","review"]}]\'',
      'council.members \'[{"integration":"pi","roles":null}]\'',
      "vcs.stateMode work",
      "vcs.allowWords a --scope both",
      "vcs.allowWords a b",
      "vcs.allowWords",
      "vcs.allowWords a --dry-run",
      "telemetry.enable false --scope project",
      "pi.routes.root.model glm-5.4",
      "pi.routes.root.thinking max",
      "codex.enable false --dry-run",
    ].map((line) => no(`settings set ${line}`)),
    no("settings unset nothing.here"),
    no("settings set pi.features.computerUse true --scope project", {
      [USER]: json({ pi: { features: { computerUse: false } } }),
    }),
    no("settings unset pi.features.computerUse --scope project"),
    // A price by a number would move to the front in JavaScript.
    no('settings set t3.plans \'{"b": 1, "7": 2}\''),
  ])
})

test("a file that is not a config, an older one, and what only the JavaScript reads", () => {
  const after = (config: string, line = "settings list") =>
    handed(line, { files: { [USER]: config } })
  return both([
    after(""),
    after('{\n  // mine\n  "vcs": {}\n}', `settings set vcs.allowWords a ${YES}`),
    after("{", `settings set vcs.allowWords a ${YES}`),
    after("[]"),
    after(json({ mine: 1 }), `settings set vcs.allowWords a ${YES}`),
    after(json({ "vcs.allowWords": ["a"] })),
    after(json({ telemetry: { enable: "yes" } })),
    after(json({ vcs: null })),
    after(json({ vcs: { api: true } })),
    after(
      json({ routing: {}, vcs: { allowWords: ["a"] } }),
      `settings set vcs.allowWords b ${YES}`,
    ),
    after(json({ pi: { features: { web: "off" } } })),
    after(json({ pi: { routes: { root: { model: "gpt-6.2" } } } }), "settings list pi.routes"),
    after(json({ pi: { provider: "zai" } }), "settings list pi.routes"),
    call("settings list"),
    after(json({}), "settings get telemetry.enable --integration vim"),
    // The first of two equal keys keeps its place and the last its value.
    call(`settings set intents.requireShip true ${YES}`, {
      files: {
        [USER]: '\n{"vcs":{},"pi":{"enable":true},"vcs":{"allowWords":["\\u00e9\\u007f/"]}}\r\n',
      },
    }),
  ])
})

test("the mark of an older version that turned the telemetry off", () =>
  both([
    handed("settings get telemetry.enable --integration pi", {
      files: { "../home/.pi/agent/holyagent/telemetry/off": "" },
    }),
    handed(`settings set telemetry.enable true ${YES}`),
    call("settings get telemetry.enable --integration pi"),
  ]))

test("the links and the permissions of the file stay, and a link in a project is refused", async () => {
  const run = async (side: "Blood" | "JavaScript") => {
    await make()
    const home = join(root, "home")
    const real = join(root, "dotfiles/config.json")
    await Bun.write(real, '{"vcs":{}}')
    await chmod(real, 0o664)
    await mkdir(join(home, ".holyagent"))
    await symlink(real, join(home, ".holyagent/config.json"))
    const change = (...words: ReadonlyArray<string>) =>
      start(commandOf(side), ["settings", "set", ...words, "--user-answer", "yes"], {})
    const own = await change("vcs.allowWords", "a")
    const mode = (await stat(real)).mode & 0o777
    const linked = (await lstat(join(home, ".holyagent/config.json"))).isSymbolicLink()
    await mkdir(join(root, "project/elsewhere"))
    await symlink("elsewhere", join(root, "project/.holyagent"))
    const refused = await change("vcs.allowWords", "b", "--scope", "project")
    return { own, mode, linked, refused, text: await readFile(real, "utf8") }
  }
  const javascript = await run("JavaScript")
  expect(await run("Blood")).toEqual(javascript)
  expect(javascript).toMatchObject({ mode: 0o664, linked: true, refused: { code: 4 } })
})
