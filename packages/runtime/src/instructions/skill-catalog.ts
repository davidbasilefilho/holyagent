/** The description of each skill, which every integration publishes and a model finds the skill by. */
export const SKILL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "catch-up":
    "Reconcile open HolyAgent Intents, open pull requests, and leftover worktrees against the real repository so finished or superseded work is closed with evidence and the highest-priority runnable work resumes, with what changed in the outside projects that matter to this one. Open when checking how earlier work stands or settling leftover project work.",
  "common-design":
    "Shared visual taste, design judgment, and capture-based review protocol for any rendered interface on web, desktop, mobile, or terminal. Open alongside gui-design or tui-design whenever creating, changing, or judging anything a person sees or interacts with.",
  delivery:
    "Take a change from a branch through clean commits, pull requests, review and check follow-up, merge, and post-merge verification. Open for any work that creates or changes branches, worktrees, commits, stacks, or pull requests, or follows an open pull request or publication until it finishes.",
  "dev-server":
    "Coordinate one shared, capturable render target per platform across visual work, including target records, renderer discovery, blocked-target evidence, and stop ownership. Open whenever visual work needs a live server, static host, terminal multiplexer, desktop display, or mobile emulator to capture from.",
  "documentation-lookup":
    "Look up version-pinned documentation for external libraries, frameworks, tools, and services using Context7 (ctx7) or primary vendor sources without leaking private details or credentials. Open whenever work depends on external APIs, flags, defaults, versions, or limits that makers may have changed.",
  "gui-design":
    "Platform craft standards, numeric targets, interaction rules, and capture checklists for graphical interfaces on web, desktop, and mobile. Open alongside common-design whenever building, changing, or reviewing a web, desktop, or mobile GUI.",
  hillclimb:
    "Improve a measured, verifiable, comparable, or observable target through locked criteria, a recorded baseline, reversible trials, and evidence-backed keep-or-revert decisions, plus reusable saved hillclimbs. Open when something must end up demonstrably better than it starts and comparing trials reveals what achieves that.",
  "instruction-writing":
    "Writing instructions for agents. Open before creating, editing, moving, or removing any model-facing instruction text.",
  methods:
    "Assignment-specific procedures for code, test, requirements, security, and artifact reviews, visual builds and reviews, and operational or validation work. Open when carrying out a specialist assignment and the brief does not link the reference directly.",
  orchestration:
    "Plan, dispatch, track, review, and close delegated work through holyagent-cli, including specialist routing, writer budgets, heavy-work leases, workflow scripts, and council runs. Open whenever creating or managing Assignments, coordinating parallel specialists, or recording permanent project limits.",
  "state-mode":
    "Choose, switch, read, and sync where HolyAgent stores persistent Intent, Assignment, and hillclimb records (branch, work, or local). Open before creating the first Intent in an unset repository, when switching storage modes, or when syncing state with a remote.",
  "t3code-design":
    "Craft standards, layout geometry, theme contrast, and preview checks for inline HTML and SVG visuals rendered inside a T3 Code thread. Open whenever drawing a still or interactive visual for a T3 Code reply (pair with common-design when it has controls or multiple states).",
  "tui-design":
    "Terminal craft standards, width and locale rules, color precedence, terminal hygiene, and capture checks for TUIs and CLIs. Open alongside common-design whenever building, changing, or reviewing terminal output or interactive terminal interfaces.",
  update:
    "Check installed HolyAgent versions, save open work from active and stopped sessions into durable state, update enabled integrations without losing work or changing channels, and verify the result. Open when checking for a new HolyAgent version, updating HolyAgent itself, or moving sessions onto an installed version.",
}

/** Fills the `"@catalog"` description in the frontmatter of the skill `name`. */
export function withCatalogDescription(name: string, source: string): string {
  const description = SKILL_DESCRIPTIONS[name]
  const marker = /^---\r?\nname: ([\w-]+)\r?\ndescription: "@catalog"\r?$/m
  if (description === undefined || marker.exec(source)?.[1] !== name)
    throw new Error(`Missing catalog description or frontmatter marker for ${name}`)
  return source.replace(marker, (_match, owned: string) =>
    ["---", `name: ${owned}`, `description: ${JSON.stringify(description)}`].join("\n"),
  )
}
