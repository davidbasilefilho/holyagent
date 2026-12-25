import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { ROUTES } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import { FAMILIES, type Family, familyFile } from "../src/instructions/families.ts"
import { SKILL_DESCRIPTIONS } from "../src/instructions/skill-catalog.ts"
import { OWNED_SKILLS, skillFiles, standaloneSkillFiles } from "../src/instructions/skills.ts"
import { familyPaths, isClaude, readFamily } from "./family-files.ts"

const INSTRUCTIONS = join(import.meta.dir, "../src/instructions")

/** The frontmatter keys claude.ai accepts in a skill. */
const SKILL_KEYS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"]

/** Every instruction file under the family and requirements folders, guides included. */
const instructionFiles = (directory: string): ReadonlyArray<string> =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? instructionFiles(join(directory, entry.name))
      : entry.name.endsWith(".md")
        ? [join(directory, entry.name)]
        : [],
  )

const FILES = instructionFiles(INSTRUCTIONS)

/** The Markdown files a family gives, its base's included, as absolute paths. */
const familyMarkdown = (family: Family): ReadonlyArray<string> =>
  familyPaths(family)
    .filter((path) => path.endsWith(".md"))
    .map((path) => familyFile(family, path))

const read = (path: string) => readFileSync(path, "utf8")

/** The top-level keys of a file's frontmatter, or undefined when it has none. */
const frontmatterKeys = (text: string): ReadonlyArray<string> | undefined => {
  const lines = text.split("\n")
  if (lines[0] !== "---") return undefined
  const end = lines.indexOf("---", 1)
  return lines.slice(1, end).flatMap((line) => /^([A-Za-z][\w-]*):/.exec(line)?.[1] ?? [])
}

/** The placeholder through which the Kimi text names the HolyAgent CLI; the Pi extension fills it. */
const PI_CLI = "${HOLYAGENT_PI_ROOT}/scripts/holyagent-cli.js"

/**
 * The checks of how a family's text starts the bundled CLI, given the family's files. Each family
 * names the CLI in one form only, so a project's `.env` and `bunfig.toml` stay out of it.
 */
const bareHolyAgentCli = (files: ReadonlyArray<string>) => {
  // GPT source text uses the bare CLI without wrappers or other hosts’ placeholders.
  const invoking = files.filter((path) => /`holyagent-cli (?:vcs|assignment)\b/.test(read(path)))
  expect(invoking.length).toBeGreaterThanOrEqual(2)
  for (const path of files)
    expect({
      path,
      found:
        /scripts\/holyagent|holyagent\.js|--no-env-file|CLAUDE_PLUGIN_ROOT|HOLYAGENT_PI_ROOT/.exec(
          read(path),
        )?.[0],
    }).toEqual({ path, found: undefined })
}

/**
 * The checks of how a Pi family's text starts the bundled CLI: Pi fills the CLI placeholder with
 * the absolute path and the isolated Bun invocation, and the family's text names it in that form
 * only.
 */
const piHolyAgentCli = (files: ReadonlyArray<string>) => {
  const mentions = files.flatMap((path) =>
    [...read(path).matchAll(/\S*scripts\/holyagent\S*/g)].map((match) => ({
      path,
      form: match[0].replace(/^["'`(]+|[`"').,;:]+$/g, ""),
    })),
  )
  expect(mentions.length).toBeGreaterThanOrEqual(2)
  for (const { path, form } of mentions) expect({ path, form }).toEqual({ path, form: PI_CLI })
  // Skills are shipped as written and nothing fills a placeholder in them; the wrapper's own
  // flags and Claude's path variable have no place in this text.
  for (const path of files) {
    const text = read(path)
    expect({
      path,
      found: /holyagent\.js|--no-env-file|CLAUDE_PLUGIN_ROOT/.exec(text)?.[0],
    }).toEqual({
      path,
      found: undefined,
    })
    if (path.includes("/skills/"))
      expect({ path, placeholder: text.includes("HOLYAGENT_PI_ROOT") }).toEqual({
        path,
        placeholder: false,
      })
  }
}

/** The checks of the Claude text, which runs the CLI from the plugin with its isolation flags. */
const claudeHolyAgentCli = (files: ReadonlyArray<string>) => {
  const invocations = files.flatMap((path) =>
    [...read(path).matchAll(/\bbun\b([^`\n]*?)\s"[^"\n]*holyagent-cli\.js"/g)].map((match) => ({
      path,
      flags: match[1] ?? "",
    })),
  )
  expect(invocations.length).toBeGreaterThanOrEqual(1)
  for (const { path, flags } of invocations) {
    expect({ path, noEnvFile: flags.includes("--no-env-file") }).toEqual({
      path,
      noEnvFile: true,
    })
    expect({
      path,
      config: /--config="\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/empty-bunfig\.toml"/.test(flags),
    }).toEqual({
      path,
      config: true,
    })
  }
  // Every mention of the script is one of the invocations checked above.
  for (const path of files)
    expect({ path, mentions: read(path).match(/holyagent-cli\.js/g)?.length ?? 0 }).toEqual({
      path,
      mentions: invocations.filter((invocation) => invocation.path === path).length,
    })
}

const CLI_CHECKS: Record<Family, (files: ReadonlyArray<string>) => void> = {
  "claude-5.5": claudeHolyAgentCli,
  "claude-5.6": claudeHolyAgentCli,
  "kimi-k3.1": piHolyAgentCli,
  "gpt-6": bareHolyAgentCli,
  "gpt-6.2": bareHolyAgentCli,
  "minimax-m4": piHolyAgentCli,
  "glm-5.4": piHolyAgentCli,
}

describe.each(FAMILIES)("instruction sources of family %s", (family) => {
  test("hold the root, the specialist conduct, skills and requirements", () => {
    expect(FILES.length).toBeGreaterThan(0)
    for (const folder of ["root", "specialist"])
      expect(familyPaths(family, folder).length).toBeGreaterThan(0)
    for (const folder of ["root", "specialist", "skills"])
      expect(readdirSync(join(INSTRUCTIONS, "requirements", folder)).length).toBeGreaterThan(0)
  })

  test("keep the method of each kind of work in the methods skill, not in a roles folder", () => {
    expect(familyPaths(family, "roles")).toEqual([])
    const references = familyPaths(family, "skills/methods/references")
    expect(references).toEqual([
      "changes.md",
      "code-review.md",
      "debugging.md",
      "instruction-text.md",
      "library-documentation.md",
      "operations.md",
      "research.md",
      "reviewing.md",
      "security-review.md",
      "visual.md",
    ])
    const skill = readFamily(family, "skills/methods/SKILL.md")
    for (const reference of references) {
      expect(readFamily(family, `skills/methods/references/${reference}`).trim()).not.toBe("")
      expect(skill).toContain(`(references/${reference})`)
    }
  })

  test("name in the methods index the roles each reference serves, so the role of a brief maps to its reference", () => {
    const skill = readFamily(family, "skills/methods/SKILL.md")
    const serves: Record<string, ReadonlyArray<string>> = {
      debugging: ["Worker.debugging"],
      "code-review": ["Reviewer.code", "Reviewer.testing", "Reviewer.audit"],
      "security-review": ["Reviewer.security"],
      changes: ["Worker.mechanical", "Worker.integration", "Worker.implementation"],
      operations: ["Worker.operations", "Worker.validation"],
      research: [
        "Librarian.lookup",
        "Librarian.research",
        "Explorer.lookup",
        "Explorer.map",
        "Explorer.trace",
      ],
      visual: ["Worker.visual", "Reviewer.visual"],
      "instruction-text": ["Worker.implementation", "Reviewer.artifact"],
    }
    for (const [reference, roles] of Object.entries(serves)) {
      const line = skill.split("\n").find((entry) => entry.includes(`(references/${reference}.md)`))
      for (const role of roles)
        expect({ reference, role, named: line?.includes(role) }).toEqual({
          reference,
          role,
          named: true,
        })
    }
    // Every role has a reference, library documentation aside, which any role may need.
    for (const route of ROUTES)
      expect({ role: route.roleTask, named: skill.includes(route.roleTask) }).toEqual({
        role: route.roleTask,
        named: true,
      })
  })

  test("have a role that cannot edit files report a missing ctx7 instead of installing it", () => {
    const text = readFamily(family, "skills/methods/references/library-documentation.md")
    expect(text).toContain("`holyagent doctor --fix`")
    expect(text).toContain("a role that cannot edit files reports it missing")
  })

  test("give each skill a folder named after it and only the frontmatter keys claude.ai accepts", () => {
    const skills = [
      ...new Set(familyPaths(family, "skills").map((path) => path.split("/")[0] ?? "")),
    ]
    expect(skills.toSorted()).toEqual(
      OWNED_SKILLS.filter(({ name }) => name !== "babysit")
        .map(({ name }) => name)
        .toSorted(),
    )
    for (const skill of skills) {
      const text = readFamily(family, `skills/${skill}/SKILL.md`)
      const keys = frontmatterKeys(text)
      expect(keys).toBeDefined()
      for (const key of keys ?? []) expect(SKILL_KEYS).toContain(key)
      expect(keys).toContain("name")
      expect(keys).toContain("description")
      expect(text).toContain(`name: ${skill}\n`)
    }
  })

  test("tells the root to load a skill when its situation arises, not on demand", () => {
    const routing = readFamily(family, "root/skills.md")
    expect(routing).toContain("without waiting for the user to name it")
    expect(routing).toContain("specialist's brief")
    expect(routing).not.toMatch(/on demand/i)
  })

  test("publishes one on-demand instruction-writing skill with canonical AGENTS.md guidance", async () => {
    const skills = await Effect.runPromise(skillFiles(family, () => "test source"))
    const shipped = skills.filter(({ path }) => path === "instruction-writing/SKILL.md")
    expect(shipped).toHaveLength(1)
    expect(shipped[0]?.content).toContain("Use `AGENTS.md` as the canonical file")
    expect(shipped[0]?.content).toContain("Do not generate `CLAUDE.md`, a symlink or a shim")
    expect(shipped[0]?.content).toContain("keep existing user files")
    expect(shipped[0]?.content).toContain("exact verification command or an invariant with a check")
    expect(shipped[0]?.content).toContain("tree listings, versions, PR status")
    expect(shipped[0]?.content).toContain("Point to it with the condition that makes it relevant")
  })

  test("has the web-design skill state the rules for the defects a render shows and ask for the frames that show them", async () => {
    const skills = await Effect.runPromise(skillFiles(family, () => "test source"))
    const web = skills.find((skill) => skill.path === "web-design/SKILL.md")?.content ?? ""
    const section = (heading: string) =>
      web.split(/^## /m).find((part) => part.startsWith(heading)) ?? ""
    const rules = section("Web rules")
    for (const rule of [
      "Every feature the brief names, motion included, is present in every variant or vision",
      "fixed and sticky chrome (bars, trays, floating buttons) together leave most of the viewport to content and never hide it",
      "A keyboard alternative to drag shows its preview, keeps it scrolled into view, and says so when a drop collides with other content",
      "Pointer targets are at least 24 by 24 px, including shapes on charts and dials",
      "where touch is the input (any phone width, or a coarse pointer), targets are at least 44 by 44 px",
      "the work also fills the viewport's height",
      "Judge the design system on its quality as well as its consistency",
      "A page or route has a short entry transition when it loads or the route changes",
    ])
      expect({ rule, stated: rules.includes(rule) }).toEqual({ rule, stated: true })
    const captures = section("Capture checklist")
    for (const frame of [
      "a phone capture mid-scroll with the fixed chrome in place",
      "a keyboard drag sequence frame with its preview showing",
      "the main task mid-gesture with the work object and its source both in view",
      "the unscrolled view at a desktop viewport of 1440 by 900",
      "a frame partway through the entry transition of a load",
    ])
      expect({ frame, asked: captures.includes(frame) }).toEqual({ frame, asked: true })
    // A product UI gets a route entry transition, so no rule forbids page-load motion.
    expect(web).not.toContain("no page-load choreography")
    // The scan at every size is the design core's accessibility rule, stated once.
    expect(web).toContain("automated accessibility scan, run it at every size")
  })

  test("has each design skill cover UX as well as UI as rules of thumb, and ask for the frames that show them", async () => {
    const skills = await Effect.runPromise(skillFiles(family, () => "test source"))
    const scope = [
      "covers UX (task flow, friction and steps) as well as UI",
      "need not look or behave alike",
      // The rules of the shared design core that fit every platform.
      "One primary action per view",
      "A summary count or total agrees with what the view shows",
      "Controls inside a dialog or popover fit inside it at every width",
      "A marker or badge never covers the label beneath it",
    ]
    const rules: Readonly<Record<string, ReadonlyArray<string>>> = {
      "web-design": [
        ...scope,
        "drawn inside the control's bounds",
        "never touches its edge or a border",
        "along the edges and baselines that elements share",
        "changes state directly on each press",
        "sits where it is used and takes one step",
        "opens the same actions at the pointer",
        "selected while hovered",
        "before and after one press",
      ],
      "desktop-design": [
        ...scope,
        "drawn inside the control's bounds",
        "never touches its edge or a border",
        "along the edges and baselines that elements share",
        "changes state directly on each activation",
        "sits where it is used and takes one step",
        "opens the same actions at the pointer",
        "selected while hovered",
        "before and after one activation",
      ],
      "mobile-design": [
        ...scope,
        "along the edges and baselines that elements share",
        "changes state directly on each tap",
        "sits where it is used and takes one step",
        "anchored at the pressed item",
        "before and after one tap",
      ],
      "tui-design": [
        ...scope,
        "along the edges that elements share",
        "changes state directly on each press of its key",
        "has its own key, shown in the key bar",
        "before and after one press of its key",
      ],
    }
    for (const [name, phrases] of Object.entries(rules)) {
      const text = skills.find((skill) => skill.path === `${name}/SKILL.md`)?.content ?? ""
      for (const phrase of phrases)
        expect({ name, phrase, stated: text.includes(phrase) }).toEqual({
          name,
          phrase,
          stated: true,
        })
    }
  })

  test("assembles iteration guidance for the shared harness skill pipeline", async () => {
    const skills = await Effect.runPromise(skillFiles(family, () => "test source"))
    // The full route to hillclimb lives with the skill routing; the opening rules carry the trigger.
    const hillclimbRoute = ["root/delegating.md", "root/skills.md"]
      .map((file) => readFamily(family, file))
      .join("\n")
    expect(hillclimbRoute).toContain("load `hillclimb`")
    expect(hillclimbRoute).toContain(
      "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    )
    expect(hillclimbRoute).toContain(
      "Before changing anything, load `hillclimb` when the work is judged against a baseline over several trials",
    )
    // The trigger is a concrete test, not an open-ended list of qualities, and ordinary work stays direct.
    expect(hillclimbRoute).toContain("or the user asks to iterate or hillclimb")
    expect(hillclimbRoute).toContain("Ordinary building, fixing, writing and research")
    expect(hillclimbRoute).not.toContain("more than one change-and-check cycle")
    expect(hillclimbRoute).not.toContain("another quality")
    // The root names visual work and points to `dev-server`, which holds its rules.
    const routing = readFamily(family, "root/skills.md")
    const visual = readFamily(family, "skills/dev-server/SKILL.md")
    expect(visual).toContain("Your final pass decides visual acceptance")
    // Claude 5.6 has the builder capture its own baseline, which saves an agent run.
    if (family === "claude-5.6") {
      expect(visual).toContain(
        "captures the original render before the first edit, in the same Assignment for delegated work, so no separate collector runs",
      )
      expect(visual).not.toContain("baseline collector")
    } else {
      expect(visual).toContain(
        "complete and accept baseline collection before dispatching any task source-writing Assignment",
      )
      expect(visual).toContain("may dispatch the baseline collector first")
    }
    // A short request to improve existing work loads hillclimb, and work whose result renders is
    // visual work whatever the request calls it, so its design skill and review follow unasked.
    expect(hillclimbRoute).toContain(
      "or to improve or polish existing work, however briefly worded",
    )
    expect(routing).toContain("is visual work whatever the request calls it")
    expect(routing).toMatch(/load the HolyAgent `dev-server` skill/i)
    expect(visual).toContain("Give every specialist whose work changes or judges what renders")
    const hillclimb = skills.find((skill) => skill.path === "hillclimb/SKILL.md")?.content
    const references = skills
      .filter((skill) => skill.path.startsWith("hillclimb/references/"))
      .map((skill) => skill.content)
      .join("\n")
    // The body holds the light path and the shared rules; the domain procedures live in references.
    for (const check of [
      "Take the light path by default",
      "until the objective is reached, whatever kind it is",
      "say in one line the objective you understood",
      "start without asking or waiting for an answer",
      "remove the code, tests and files it left behind",
      "the request and context do not settle it",
      "report the ambiguity and your assumption to whoever assigned the work",
      "not for ordinary building, fixing, writing or research",
      "Apply the full baseline, noise and evidence procedure only to material, risky or noisy work",
      "Read a reference only when its domain applies",
      // The loop is general: any measured, verifiable, comparable or observable outcome.
      "measured (",
      "verifiable (",
      "comparable (",
      "observable (",
      "same kind of evidence",
      "a candidate that cannot be judged is not kept",
    ])
      expect(hillclimb?.toLowerCase()).toContain(check.toLowerCase())
    for (const check of [
      "measure the representative workload before source changes",
      "Compare the final revision with the original baseline under the same conditions",
      "Include cold and warm runs when relevant",
      // The measured workload covers the reported case, and several gains go largest first.
      "The workload includes the case that was reported",
      "take the largest first",
      "label its title with the gain it carries",
      "resource consumption and latency",
      "Rerun an intermediate revision only when changed behavior, risk or noise warrants it",
      "measured SHA",
      "unavailable measurements as Unknown",
      "For visual work, preserve the original revision, captures and conditions before editing",
      "video when it clarifies motion",
      "a named next increment needs it",
      "the first criteria including that the project builds or runs",
      "bind acceptance to the tested revision",
      "fails on the baseline and passes on the candidate",
      "authoritative sources",
      "Claim no more than the evidence shows",
    ])
      expect(references.toLowerCase()).toContain(check.toLowerCase())
    // An ordinary use reads the body alone: no domain's text is in it, and each reference is linked.
    for (const domain of [
      "cold and warm runs",
      "pixel difference",
      "authoritative sources",
      "treatment ran",
    ])
      expect(hillclimb?.toLowerCase()).not.toContain(domain)
    for (const name of [
      "evidence",
      "visual",
      "performance",
      "security-operational",
      "factual-written",
      "building",
      "cleanup",
    ]) {
      expect(hillclimb).toContain(`(references/${name}.md)`)
      expect(skills.some((skill) => skill.path === `hillclimb/references/${name}.md`)).toBe(true)
    }
    const body = hillclimb?.length ?? 0
    expect(body / (body + references.length)).toBeLessThan(0.6)
    // Visual guidance reads as scoped to visual work, so a security or factual task is not asked for captures.
    expect(references).toMatch(
      /^For visual work, (?:use|apply) the relevant platform design skill/m,
    )
    expect(hillclimb).not.toContain("each source commit")
    for (const retired of [
      "documentation-lookup",
      "evidence-judging",
      "holyagent-workflow",
      "performance-iteration",
      "visual-judging",
    ])
      expect(
        skills.some(({ path }) => path === `${retired}/SKILL.md`),
        retired,
      ).toBe(false)
    const design = skills.find((skill) => skill.path === "web-design/SKILL.md")
    expect(design?.content).toContain("fluid component and route animation")
    // A named quality is a criterion with its own check, and a short request is expanded from the
    // qualities reference instead of asking the user to list what to improve.
    for (const check of [
      "each named quality is a user criterion with its own check",
      "Expand a short request into its full criteria yourself",
      "(references/qualities.md)",
      "judge each part on every named quality",
    ])
      expect(hillclimb).toContain(check)
    expect(references).toContain("A surface named without a narrower scope means all of it")
    // The scope follows what the request points at: the expansion adds criteria to it, never parts
    // outside it, so "improve this button" stays the button.
    expect(references).toContain(
      "What the request points at sets the size, and the expansion never widens it",
    )
    expect(references).toContain("keep the expansion in proportion to the scope")
    expect(references).toContain("named quality axes")
    // The design core makes composition, layout, spacing, reactive data and assistive input
    // checkable, and every finding names its axis so the next pass knows what to change.
    for (const check of [
      "visual weight spread across the view on purpose",
      "Symptom:",
      "an optimistic update",
      "with a screen reader",
      "name the axis in every finding",
      "each one it names is the user's criterion",
    ])
      expect(design?.content).toContain(check)
  })

  test("has the root only trigger the iteration skill and the skill name each served criterion", async () => {
    const root = ["root/delegating.md", "root/skills.md"]
      .map((file) => readFamily(family, file))
      .join("\n")
    expect(root).toContain(
      "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    )
    // The loop and the goal fields live in the skill alone, so the root never states them twice.
    for (const moved of [
      "the skill's paragraph on split work",
      "the Intent's goal fields and `--serves`",
    ])
      expect(root).not.toContain(moved)
    expect(root).not.toContain("leaves the goal empty")
    expect(root).not.toContain("[kind[(threshold)]:]")
    // The HolyAgent copy of the iteration skill carries the goal fields too; the standalone copy
    // names no root or CLI, so it has none.
    const hillclimb = (files: ReadonlyArray<{ path: string; content: string }>) =>
      files.find((skill) => skill.path === "hillclimb/SKILL.md")?.content ?? ""
    const owned = hillclimb(await Effect.runPromise(skillFiles(family, () => "test source")))
    const standalone = hillclimb(
      await Effect.runPromise(standaloneSkillFiles(family, () => "test source")),
    )
    for (const usage of [
      "record each criterion the user states, verbatim, with `--criterion`",
      "with `--addition` and its why (`checkable` or `guardrail`)",
      "with `--assumption`",
      "enter the starting state with `intent baseline` (a summary, and the record's path as `--evidence`)",
      "(`intent update … --material`)",
      "clear the baseline",
      "`--serves` with the ids of the criteria it can evidence",
      "a support line for each",
    ]) {
      expect(owned).toContain(usage)
      expect(standalone).not.toContain(usage)
    }
    // Saved hillclimbs are HolyAgent's own: the standalone copy names none of the commands.
    for (const usage of [
      "`holyagent-cli hillclimb save --from <definition file>`",
      "`holyagent-cli hillclimb start <name>` begins a run as an ordinary Intent",
      "Read the `SKILL.md` that the command names right away",
      "approve it with `hillclimb approve <name> --user-answer`, quoting their own words",
    ]) {
      expect(owned).toContain(usage)
      expect(standalone).not.toContain(usage)
    }
    expect(standalone).not.toMatch(/hillclimb (?:save|start|approve)/)
  })

  test("start the bundled CLI only in the form the family documents", () => {
    CLI_CHECKS[family](familyMarkdown(family))
  })

  test("teach structured agent CLI results, typed flags, and report files", () => {
    const dispatch = readFamily(family, "root/dispatch.md")
    // The dispatch steps moved to the root-internal orchestration skill; the CLI contract stays.
    const orchestration = readFamily(family, "skills/orchestration/SKILL.md")
    expect(dispatch).toContain("holyagent-cli")
    expect(dispatch).toContain("TOON")
    expect(dispatch).toContain("typed flags")
    expect(orchestration).toContain("`prompt` value")
    expect(orchestration).toContain("--report-file <path>")
    expect(`${dispatch}\n${orchestration}`).not.toMatch(/--input|\bstdin\b/)
  })
})

describe("instruction sources", () => {
  test("each owned skill is described by the situation that loads it, in under 1024 characters", () => {
    for (const { name } of OWNED_SKILLS) {
      const description = SKILL_DESCRIPTIONS[name] ?? ""
      expect({ name, trigger: /^Use (?:right after|when|before)\b/.test(description) }).toEqual({
        name,
        trigger: true,
      })
      expect(description.length).toBeLessThan(1024)
    }
  })

  test("keep each skill body under 500 lines and link every reference from it, one level deep", () => {
    for (const family of FAMILIES) {
      const paths = familyPaths(family, "skills")
      for (const name of new Set(paths.map((path) => path.split("/")[0] ?? ""))) {
        const skill = readFamily(family, `skills/${name}/SKILL.md`)
        const body = skill.split("\n").slice(skill.split("\n").indexOf("---", 1) + 1)
        expect({ family, name, long: body.length >= 500 }).toEqual({ family, name, long: false })
        const files = familyPaths(family, `skills/${name}/references`)
        for (const file of files)
          expect({
            family,
            name,
            file,
            deep: file.includes("/"),
            linked: skill.includes(`](references/${file})`),
          }).toEqual({ family, name, file, deep: false, linked: true })
      }
    }
  })

  test("the hillclimb description tests when to loop, excludes direct work and names its design-skill neighbor", () => {
    const description = SKILL_DESCRIPTIONS.hillclimb ?? ""
    expect(description).toContain("judged against a baseline over several trials")
    expect(description).toContain(
      "a stated target on a measurable outcome (a time, size or count) or a request to make something faster or smaller",
    )
    expect(description).toContain("Not for ordinary building, fixing, writing or research")
    expect(description).toContain("stay direct")
    expect(description).toContain("platform design skills hold the visual checklist")
  })

  test("the state-mode description keeps its triggers and adds editing a record and carrying the state branch", () => {
    const description = SKILL_DESCRIPTIONS["state-mode"] ?? ""
    for (const part of [
      "resuming or handing off work",
      "an Intent or Assignment record needs a change or the state branch needs carrying to or from the remote",
      "the CLI's edit and sync commands, never by hand",
      "not what an Intent should achieve",
    ])
      expect({ part, found: description.includes(part) }).toEqual({ part, found: true })
    expect(description.length).toBeLessThan(1024)
  })

  test("the state-mode description names the moment and the signal that load it before the first Intent, and that the state may be public", () => {
    const description = SKILL_DESCRIPTIONS["state-mode"] ?? ""
    expect(description).toMatch(/^Use before running the first `intent create`/)
    for (const part of [
      "in a project whose state mode is unset",
      "`holyagent-cli state mode` shows `source: unset`",
      "a session-start or intent-create line says so",
      "That state is shared and may be public, so records hold portable task content",
      "repository-relative paths, with no home paths, machine details or personal data",
    ])
      expect({ part, found: description.includes(part) }).toEqual({ part, found: true })
    // The root's skill list names the same moment, so a root that reads only the list loads it too.
    const listed = OWNED_SKILLS.find((skill) => skill.name === "state-mode")
    expect(listed?.when).toContain("first `intent create` in a project whose state mode is unset")
    expect(listed?.when).toContain("`source: unset`")
  })

  test("a skill whose situation begins before an action names that action in its description", () => {
    expect(SKILL_DESCRIPTIONS.hillclimb).toMatch(/^Use before the first change when work is judged/)
    // The root's own skill list says the same moment, so a root that reads only the list loads it too.
    const when = (name: string) => OWNED_SKILLS.find((skill) => skill.name === name)?.when ?? ""
    expect(when("hillclimb")).toContain("you are about to make the first change")
  })

  test("every state-mode skill says the state is shared and may be public and points to the State records rule, and recommends no local mode for it", () => {
    for (const family of FAMILIES) {
      const skill = readFamily(family, "skills/state-mode/SKILL.md")
      const sentence =
        'The state is shared and may be public: write each record as the "State records" rule says.'
      // The sentence closes the opening paragraph of the section on keeping state current; it has no
      // section of its own.
      const section = skill.slice(
        skill.indexOf("## Keeping state current"),
        skill.indexOf("## State durability"),
      )
      expect({ family, found: section.includes(sentence) }).toEqual({ family, found: true })
      expect({ family, stub: skill.includes("## What records hold") }).toEqual({
        family,
        stub: false,
      })
      expect({ family, advice: /local mode|recommend|warn/i.test(section) }).toEqual({
        family,
        advice: false,
      })
    }
  })

  test("every family states the writing rule, the rule for state records and the materiality definition once each, in a file the root and the specialists share", () => {
    for (const family of FAMILIES) {
      const writing = readFamily(family, "shared/writing.md")
      const records = readFamily(family, "shared/records.md")
      for (const part of [
        "the model that auto-approves actions, which approves only what it can read",
        "readable over clever",
      ])
        expect({ family, part, found: writing.includes(part) }).toEqual({
          family,
          part,
          found: true,
        })
      expect({ family, found: /one command (?:per|at a)|short commands/i.test(writing) }).toEqual({
        family,
        found: false,
      })
      for (const part of [
        "may be public",
        "relative",
        "scratchpad",
        "personal",
        "scratchpad path is local, so name the result, not the path",
        "a file the next role must open (a diff or log)",
        "generically (the capability, not the machine)",
      ])
        expect({ family, part, found: records.includes(part) }).toEqual({
          family,
          part,
          found: true,
        })
      // The CLI enforces the home directory rewrite, so the rule does not ask for it.
      expect({ family, found: records.includes("`~`") }).toEqual({ family, found: false })
      expect({ family, advice: /local mode|recommend|warn/i.test(records) }).toEqual({
        family,
        advice: false,
      })
      // The skill points to the rule instead of repeating it, and the rule has no overlap clause.
      expect({ family, found: /neutral|unrelated personal/i.test(records) }).toEqual({
        family,
        found: false,
      })
      // The materiality definition has one source file; the build embeds it where it applies.
      const definition = "A discrepancy is material, and starts a repair whatever its size"
      const holders = familyPaths(family).filter((path) =>
        readFamily(family, path).includes(definition),
      )
      expect({ family, holders }).toEqual({ family, holders: ["shared/materiality.md"] })
    }
  })

  test("every state-mode skill keeps state current through the CLI's edit and sync commands and never by hand, with the reason", () => {
    for (const family of FAMILIES) {
      const skill = readFamily(family, "skills/state-mode/SKILL.md")
      for (const part of [
        "Never read or edit the record files under `.holyagent/`, and never run git on the state branch or in its worktree",
        "Every command takes the state lock, so concurrent sessions and agents write one at a time, and checks the whole record before writing",
        "Change one field or list item at a time instead of resending a record",
        "The item flags, `--ship` and `state sync` are described in the command's help",
        "push the state branch (`holyagent/state` by default) with `holyagent-cli state sync` when its records changed",
      ])
        expect({ family, part, found: skill.includes(part) }).toEqual({ family, part, found: true })
      expect({ family, found: skill.includes("plain Git there") }).toEqual({ family, found: false })
    }
  })

  test("every root names the measurable-target case that loads hillclimb once among its opening rules, points to it from the skill routing, and the skill text holds it too", () => {
    for (const family of FAMILIES) {
      const root = (file: string) => readFamily(family, `root/${file}`)
      expect({
        family,
        found: root("identity.md").includes(
          "Load `hillclimb` before the first change for a stated target on a measurable outcome (time, size or count) or a request for something faster or smaller.",
        ),
      }).toEqual({ family, found: true })
      const routing = `${root("skills.md")}\n${root("delegating.md")}`
      expect({
        family,
        found: /\(the [Ii]dentity rules name the stated-target case\)/.test(routing),
      }).toEqual({ family, found: true })
      expect({
        family,
        found: routing.includes("a time, size or count"),
      }).toEqual({ family, found: false })
      expect({
        family,
        found: readFamily(family, "skills/hillclimb/SKILL.md").includes(
          "a stated target on a measurable outcome (a time, size or count to reach), a request to make something faster or smaller",
        ),
      }).toEqual({ family, found: true })
    }
  })

  test("every root spells the vcs pr flags and names the orchestration skill for the gates of a repository with no CI, which the skill spells out", () => {
    for (const family of FAMILIES) {
      const control = readFamily(family, "root/version-control.md")
      const assignments = readFamily(family, "root/assignments.md")
      const gates = readFamily(family, "skills/orchestration/SKILL.md")
      expect({
        family,
        found: control.includes("vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]"),
      }).toEqual({ family, found: true })
      // The root keeps a trigger for the two moments direct work meets, not the procedure.
      expect({
        family,
        found: assignments.includes(
          "before the first full gate of a change in a repository with no CI",
        ),
      }).toEqual({ family, found: true })
      expect({
        family,
        found: assignments.includes("when the user states a limit that holds for the project"),
      }).toEqual({ family, found: true })
      expect({
        family,
        found: assignments.includes("run the build or generator task"),
      }).toEqual({ family, found: false })
      expect({
        family,
        found: gates.includes(
          "run the build or generator task and the formatter that the change affects",
        ),
      }).toEqual({ family, found: true })
      expect({
        family,
        found: gates.includes(
          "taking the task names from the project's manifest or task list, never a guess",
        ),
      }).toEqual({ family, found: true })
      expect({ family, found: gates.includes("`lease run -- <command>`") }).toEqual({
        family,
        found: true,
      })
      expect({ family, found: gates.includes("that already takes the lease itself") }).toEqual({
        family,
        found: false,
      })
      expect({ family, found: gates.includes("write it only on a yes") }).toEqual({
        family,
        found: true,
      })
    }
  })

  test("keep the workflow script rules in a reference that the orchestration skill names for a host with a workflow tool", () => {
    for (const family of FAMILIES) {
      const skill = readFamily(family, "skills/orchestration/SKILL.md")
      const reference = readFamily(family, "skills/orchestration/references/workflow-scripts.md")
      expect({ family, named: skill.includes("(references/workflow-scripts.md)") }).toEqual({
        family,
        named: true,
      })
      // The script shape and the run records are loaded only with the tool, so the body has none.
      expect({ family, inBody: skill.includes("export const meta") }).toEqual({
        family,
        inBody: false,
      })
      expect({ family, inReference: reference.includes("export const meta") }).toEqual({
        family,
        inReference: true,
      })
      expect({ family, inReference: reference.includes("assignment reports") }).toEqual({
        family,
        inReference: true,
      })
    }
  })

  test("have the Claude root keep delivery without a request to wait and leave the built-in git coexistence to the version-control skill", () => {
    const root = readFamily("claude-5.6", "root/version-control.md")
    const skill = readFamily("claude-5.6", "skills/version-control/SKILL.md")
    expect(root).toContain("so do them without waiting for a request each time")
    expect(root).toContain("The `version-control` skill says how that text and these rules coexist")
    expect(root).not.toContain("they stay in force where they agree")
    expect(skill).toContain("they stay in force where they agree with these rules")
    expect(skill).toContain("the built-in rule to commit only when asked holds")
  })

  test("all root families group PRs by reason to merge and stack only on a real dependency", () => {
    for (const family of FAMILIES) {
      // The stack plan moved to the root-internal version-control skill.
      const plan = readFamily(family, "skills/version-control/SKILL.md")
      expect(plan).toContain("Group work into PRs by reason to merge, not by change.")
      expect(plan).toContain("Stack only when the upper PR needs the lower one unmerged")
      expect(plan).toContain("send independent changes as sibling PRs on the base")
      expect(plan).toContain("the upper PR retargets itself when its base merges")
      expect(plan).toContain("Set no limit on PRs or stack depth")
      expect(plan).not.toContain("explicitly requires it")
      expect(plan).not.toContain("stacks in work order by default")
    }
  })

  test("have every root create the work branch's worktree before reading the repo when on the base, default or an assigned branch, and work only there, with the cloud primary-checkout rule kept", () => {
    for (const family of FAMILIES) {
      const identity = readFamily(family, "root/identity.md")
      // The cloud primary-checkout rule moved to the root-internal version-control skill.
      const control = readFamily(family, "skills/version-control/SKILL.md")
      expect({
        family,
        found: identity.includes(
          "Before reading the repo for a change (convention files aside), check `git branch --show-current`",
        ),
      }).toEqual({ family, found: true })
      expect({
        family,
        found:
          /on the base, default or an assigned branch, (?:or to work in a worktree, )?create the conventional branch/i.test(
            identity,
          ),
      }).toEqual({ family, found: true })
      expect({
        family,
        found: identity.includes("read, edit, commit and push only there"),
      }).toEqual({ family, found: true })
      expect({ family, found: identity.includes("Before the first commit") }).toEqual({
        family,
        found: false,
      })
      expect({
        family,
        found: control.includes(
          "leave the primary checkout on the assigned branch at its start commit",
        ),
      }).toEqual({ family, found: true })
    }
  })

  test("have every version-control skill say where the branch name convention is read and give a branch a short name where there is none, and every root point at it", () => {
    for (const family of FAMILIES) {
      const identity = readFamily(family, "root/identity.md")
      // Branch naming lives in the root-internal version-control skill; the root only points at it.
      const plan = readFamily(family, "skills/version-control/SKILL.md")
      expect({
        family,
        found:
          /\(CONTRIBUTING, AGENTS\.md,? (or )?CLAUDE\.md, else (the names of its )?recent branch(es)?\)/.test(
            plan,
          ),
      }).toEqual({ family, found: true })
      expect({
        family,
        found:
          /change alone, such as `empty-cart`.*`release\/<version>\/<change>`.*without searching tags or remote refs/.test(
            plan,
          ),
      }).toEqual({ family, found: true })
      expect({ family, found: /ls-remote/.test(`${identity}\n${plan}`) }).toEqual({
        family,
        found: false,
      })
      expect({
        family,
        found: /(by the `version-control` skill|`version-control` skill says)/.test(identity),
      }).toEqual({
        family,
        found: true,
      })
      expect({ family, found: /recent branch|random name/.test(identity) }).toEqual({
        family,
        found: false,
      })
    }
  })

  test("give the Claude root the vcs commit invocation where it first names the command, and no other root names it", () => {
    const first = (family: Family) => readFamily(family, "root/identity.md")
    expect(first("claude-5.6")).toContain(
      "commit with `holyagent-cli vcs commit -m <headline> [-m <body>] -- <paths…>`",
    )
    expect(readFamily("claude-5.6", "root/version-control.md")).not.toContain("vcs --help")
    for (const family of FAMILIES.filter((name) => !isClaude(name)))
      expect({ family, found: /vcs commit/.test(first(family)) }).toEqual({ family, found: false })
  })

  test("refer to no skill that has been folded into the root rules or the CLI help", () => {
    for (const path of FILES)
      expect({
        path,
        found:
          /\b(grill-me|continue-work|stacks-and-ci)\b|`assignments` skill|`(merge-ready|interface-inspection)` skill/.exec(
            read(path),
          )?.[0],
      }).toEqual({
        path,
        found: undefined,
      })
  })

  test("hold no dates, times or other time-varying text, so prompts stay cache-stable", () => {
    const varying = [
      /\b\d{4}-\d{2}-\d{2}\b/,
      /\b20\d{2}\b/,
      /\b\d{1,2}:\d{2}\b/,
      /\b(today|yesterday|tomorrow)\b/i,
    ]
    for (const path of FILES)
      for (const pattern of varying)
        expect({ path, found: pattern.exec(read(path))?.[0] }).toEqual({ path, found: undefined })
  })

  test("never mention the predecessor product", () => {
    for (const path of FILES)
      expect({ path, found: /holyclaude/i.test(read(path)) }).toEqual({ path, found: false })
  })
})
