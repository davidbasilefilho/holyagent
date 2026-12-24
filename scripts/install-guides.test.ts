import { expect, test } from "bun:test"

const root = new URL("../", import.meta.url)
const read = (path: string) => Bun.file(new URL(path, root)).text()
const install = await read("INSTALL.md")
const guides = {
  cloud: "docs/install/codex-cloud.md",
  pi: "docs/install/t3-pi.md",
  codex: "docs/install/codex-native.md",
  claude: "docs/install/claude-code.md",
} as const
const section = (markdown: string, heading: string) =>
  markdown.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0] ?? ""
const agentCliDoc = "docs/guide/agent-cli-output.md"
const codexReadme = "packages/integrations/codex/README.md"
const cloudInstallAnchor = `${guides.cloud}#personal-account-prepare-the-existing-environment`

test("the installation router resolves the environment before questions and has one Cloud-only route", () => {
  const detection = section(install, "Detect the environment first")
  const choices = section(install, "Choose one route")
  const options = section(install, "Choose the integrations and options")
  const routes = [...choices.matchAll(/^\| [^|]+\| \[[^\]]+\]\(([^)]+)\)\s*\| ([^|]+)\|$/gm)].map(
    ([, path, questions]) => ({ path, questions: questions?.trim() }),
  )
  expect(detection).toContain("Before you ask a question or run setup")
  expect(detection).toContain("take the Cloud route immediately")
  expect(detection).toContain("even if a native question tool is available")
  expect(detection).toContain("without asking questions or trying local setup")
  expect(detection).toContain("not the channel")
  expect(detection).toContain("Install script in the existing environment")
  expect(detection).toContain(cloudInstallAnchor)
  expect(routes).toEqual([
    { path: guides.cloud, questions: "None" },
    { path: guides.pi, questions: "The options above" },
    { path: guides.codex, questions: "The options above" },
    { path: guides.claude, questions: "The options above, scope too" },
  ])
  expect(choices).toContain("never bare `holyagent setup`")
  expect(options).toContain("Outside managed Codex Cloud")
  expect(options).toContain("one decision at a time, with a recommended option first")
  expect(options).toContain("Claude Code, T3 Code with Pi, native Codex")
  expect(options).toContain("telemetry")
  expect(options).toContain("holyagent-cli setup status")
  expect(options).toContain("Keep existing settings unless the person authorizes a change")
})

test("the managed guide separates snapshot proof, source capture, and native use", async () => {
  const cloud = await read(guides.cloud)
  expect(cloud).toContain("Ask **zero questions**, even if native questions are available")
  expect(cloud).toContain("Do not run local Codex, Pi or Claude setup")
  expect(cloud).not.toMatch(/\bholyagent setup\b|\bpython\b|\?/i)
  const personal = section(cloud, "Personal account: prepare the existing environment")
  expect(personal).toContain("**Install script**")
  expect(personal).toContain("**Start skill** as they are")
  expect(personal).toContain("HOLYAGENT_CLOUD_VERSION=latest node --input-type=module")
  expect(personal).toContain("`dev` only when deliberately testing")
  expect(personal).toContain("or set an exact approved version")
  expect(personal).toContain("It prefers Bun global and falls back to npm global")
  expect(personal).toContain("successful installation log")
  expect(personal).toContain("`install-receipt.json`")
  expect(personal).toContain("`holyagent-codex-cloud-install/v2` marker is inert data")
  expect(personal).toContain("**Default Cloud** rather than the generic **Default environment**")
  expect(personal).toContain("the required `ctx7` CLI")
  expect(personal).toContain("without login, an account or an API key")
  expect(personal).toContain("leaves setup blocked")
  expect(personal).toContain("**Save** the confirmed changes")
  expect(personal).toContain("**Republish**")
  expect(personal).toContain("**new managed task**")
  expect(personal).toContain("moving npm tags do not update a published environment automatically")
  const path = section(cloud, "Resolve the CLI by name without changing PATH")
  expect(path).toContain("HOLYAGENT_CLOUD_LINK_TASK_BIN=1")
  expect(path).toContain("`$HOME/.local/bin` on the initial task PATH")
  expect(path).toContain("unchanged initial PATH of the new task")
  expect(path).toContain("separate from applying the Codex profile")
  const retest = section(cloud, "One controlled personal Cloud retest")
  expect(retest).toContain("one fresh managed task only after a concrete change has been published")
  expect(retest).toContain("matching prepared receipt")
  expect(retest).toContain("different, already authorized repository")
  expect(retest).toContain("does not provide the HolyAgent catalog")
  expect(retest).toContain("Confirm discovery from the prepared environment itself")
  expect(retest).toContain("Do not duplicate the previous run")
  expect(retest).toContain("never your existing Default Cloud")
  expect(retest).toContain("codex-cloud-prepare-candidate.mjs")
  expect(retest).toContain("commit and tarball SHA-256 in the installation log and receipt")
  expect(retest).toContain("does not resolve HolyAgent on the registry or publish anything")
  const profile = section(cloud, "Provision the effective managed profile")
  expect(profile).toContain("named `agents/*.toml` profiles separately from the skill plugin")
  expect(profile).toContain("not necessarily the pre-launch runtime's effective profile")
  expect(profile).toContain("does not establish that the managed launcher reads the Install script")
  expect(profile).toContain(
    "supported way for the owner to bind the prepared profile to the managed launcher before startup",
  )
  expect(profile).toContain("HOLYAGENT_CLOUD_CONFIGURE_CODEX=1")
  expect(profile).toContain("without a version-specific command or another bootstrap")
  expect(profile).toContain("holyagent-cli setup codex cloud --apply")
  expect(profile).toContain("It requires `CODEX_HOME` rather than choosing a local default")
  expect(profile).toContain("profile-configured")
  expect(profile).toContain("cloudActivation: unverified")
  expect(profile).toContain("No snapshot change or new task is needed")
  const verify = section(cloud, "Verify the new managed task")
  const firstCapture = verify.indexOf("**Native origin first.**")
  const delivery = verify.indexOf("**Snapshot delivery.**")
  const decision = verify.indexOf("**Native discovery.**")
  expect(firstCapture).toBeGreaterThanOrEqual(0)
  expect(delivery).toBeGreaterThan(firstCapture)
  expect(decision).toBeGreaterThan(delivery)
  expect(verify).toContain("Before shell commands or manually opening any `SKILL.md`")
  expect(verify).toContain("Match the expected `install-receipt.json` to the saved setup log")
  expect(verify).toContain("Record absolute execution and name lookup separately")
  expect(verify).toContain("not persistence or native activation")
  expect(verify).toContain("Do not reinstall in the new task")
  expect(verify).toContain("**Anonymous documentation.**")
  expect(verify).toContain('docs /reactjs/react.dev "React useState initial state" --json')
  expect(verify).toContain("do not ask for login or keys")
  expect(verify).toContain("report native loading as unverified")
  expect(verify).toContain("**Native use.**")
  expect(verify).toContain("Only after verified discovery, use the observed native")
  expect(verify).toContain("invoke one HolyAgent subagent profile by its exact native name")
  expect(verify).toContain("not a generic subagent instructed to imitate it")
  expect(verify).toContain("report evidence or Unknown for each, and change neither")
  expect(section(cloud, "Working in the HolyAgent repository")).toContain(
    "does not install the npm package, prove plugin loading or make HolyAgent available to other projects",
  )
})

test("Cloud installation points only to the personal Install script and keeps the archive separate", async () => {
  const routeDocs = [
    "INSTALL.md",
    guides.cloud,
    agentCliDoc,
    codexReadme,
    "docs/maintain/owned-skills.md",
  ]
  for (const path of routeDocs) {
    const content = await read(path)
    expect(content, path).toContain("Install script")
    expect(content, path).not.toMatch(
      /admin console|workspace[ -]+admin|\bbusiness\b|upload plugin|(?:import|upload)[^.!?\n]*\bzip\b|authorized import|use plugins|plugins\s*→\s*personal|marketplace-from-github/i,
    )
    if (path !== agentCliDoc)
      expect(content, path).not.toMatch(/\bzip\b|setup codex cloud --output/i)
  }
  const cli = await read(agentCliDoc)
  expect(section(cli, "Managed Codex Cloud setup")).not.toMatch(/--output|\bzip\b/i)
  const exporter = section(cli, "Export a local skills archive")
  expect(exporter).toContain("`skills/<name>/SKILL.md` entries in the exported ZIP")
  expect(exporter).toContain(
    "only writes a local archive and does not install or activate anything",
  )
  expect(exporter).toContain(cloudInstallAnchor.replace(/^docs\//, ""))
  expect(exporter).not.toMatch(/\b(?:two|three|both) (?:loaded |bundled )?skills\b/)
})

test("each outside route only previews its explicit setup target", async () => {
  for (const [guide, target] of [
    [guides.pi, "pi"],
    [guides.codex, "codex"],
    [guides.claude, "claude"],
  ] as const) {
    const commands = (await read(guide)).match(/^ *holyagent setup .+$/gm)
    expect(commands).toHaveLength(1)
    expect(commands?.[0]?.trimStart().split(" ")[2]).toBe(target)
    expect(commands?.[0]).toContain("--non-interactive --dry-run")
  }
})

test("Claude Code is a maintained route with separate local and cloud plugin discovery", async () => {
  const guide = await read(guides.claude)
  const local = section(guide, "Local installation")
  const hosted = section(guide, "Claude Code in the cloud")
  expect(guide).toContain("HolyAgent maintains official support")
  expect(local).toContain("claude plugin marketplace add davidbasilefilho/holyagent")
  expect(local).toContain("claude plugin install holyagent@holyagent --scope user")
  // The update alone never fetches, so the guide has to give the refresh first.
  expect(local).toContain(
    "claude plugin marketplace update holyagent\nclaude plugin update holyagent@holyagent --scope user",
  )
  expect(local).toContain("claude --agent holyagent:holyagent")
  expect(local).toContain("does not install the Claude Code plugin or prove that it loaded")
  expect(hosted).toContain("claude.ai/customize/plugins")
  expect(hosted).toContain("does not carry over")
  expect(hosted).not.toContain("claude plugin install")
  expect(section(guide, "Verify the integration")).toContain("not native startup or execution")
})

test("the README keeps the Cloud setup out and the INSTALL.md route detail in", async () => {
  const instructions = section(await read("README.md"), "🚀 How do I install it?")
  expect(instructions).not.toMatch(/<details|Install script|Managed Codex Cloud/)
  const cloud = section(install, "Detect the environment first")
  expect(cloud).toContain(cloudInstallAnchor)
  expect(cloud).toContain("a named HolyAgent role in a new managed task")
})

const anchor = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")

test("installation links point to existing files and headings", async () => {
  const cli = await read(agentCliDoc)
  const sources = [
    ["INSTALL.md", install],
    ["README.md", section(await read("README.md"), "🚀 How do I install it?")],
    [
      agentCliDoc,
      ["Managed Codex Cloud setup", "Export a local skills archive"]
        .map((heading) => section(cli, heading))
        .join("\n"),
    ],
    [codexReadme, section(await read(codexReadme), "Managed Codex Cloud")],
    ["docs/maintain/owned-skills.md", await read("docs/maintain/owned-skills.md")],
    ...(await Promise.all(
      Object.values(guides).map(async (path) => [path, await read(path)] as const),
    )),
  ] as const
  for (const [path, markdown] of sources) {
    for (const [link, href = ""] of markdown.matchAll(/\]\(([^\s)]+)\)/g)) {
      if (/^https?:/.test(href)) continue
      const destination = new URL(href, new URL(path, root))
      const hash = destination.hash.slice(1)
      destination.hash = ""
      const file = Bun.file(destination)
      const label = `${path} ${link}`
      expect(await file.exists(), label).toBe(true)
      if (hash !== "") {
        const headings = [...(await file.text()).matchAll(/^#{1,6} (.+)$/gm)].map(
          ([, title = ""]) => anchor(title),
        )
        expect(headings, label).toContain(hash)
      }
    }
  }
})

test("every guide that presents managed Codex Cloud marks it untested, welcomes pull requests and keeps local Codex supported", async () => {
  for (const path of [
    "INSTALL.md",
    guides.cloud,
    "docs/guide/usage.md",
    "docs/install/requirements.md",
    codexReadme,
  ]) {
    const text = await read(path)
    expect(text, path).toMatch(/untested/i)
    expect(text, path).toMatch(/pull requests welcome/i)
  }
  for (const path of ["INSTALL.md", guides.cloud, codexReadme]) {
    const text = await read(path)
    expect(text, path).toContain("losing his mind")
    expect(text, path).toContain("Earlier builds worked in local (native) Codex")
  }
  expect(await read("docs/guide/usage.md")).toContain("local Codex stays supported")
})
