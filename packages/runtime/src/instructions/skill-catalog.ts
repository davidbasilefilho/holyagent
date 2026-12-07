/** Discovery descriptions shared by every integration. Skill bodies may be tailored to a family. */
export const SKILL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  babysit:
    "Use when a finished change must reach its destination, and right after pushing it, opening or updating its pull request, or merging it, without waiting to be asked. Proves the change, opens the pull request and brings it to merge-ready, following its automated checks and reviews, and takes over a pull request someone else opened with credit to its author. It merges only when the user's words authorize it, then confirms that the merge produced what was expected, such as a release or package. Not for running tests while the change is still being written.",
  "desktop-design":
    "Use when building, changing or reviewing a native desktop app on Windows, macOS or GNOME: window layout and resizing, menus and toolbars, keyboard and pointer interaction, theming and accessibility. Holds the desktop checklist and visual acceptance criteria, judged on captures that keep the native window chrome. A website is web-design, a terminal app is tui-design and a phone or tablet app is mobile-design.",
  "dev-server":
    "Use when visual work needs something running to look at: a web build or served static site, a terminal UI, a desktop app, or an Android or iOS app. Starts or reuses one capturable render target per platform that the visual specialists share, and records how to reach and stop it or which prerequisite is missing. It runs the target; the platform design skills hold the checklist to judge it by.",
  hillclimb:
    "Use when a task is multi-step work to build (a new project included), fix, optimize, harden, research, write or coordinate others toward an outcome that can be checked against explicit criteria (a measured metric, a check that passes or fails, a rubric or reference comparison, or behavior observed through the real entry point), when it needs more than one change-and-check cycle or one check cannot confirm the result. Locks the criteria first, including the user's own, then iterates in small reversible steps against a baseline, keeping only what the same kind of evidence supports with guardrails held. It holds the iteration loop; the platform design skills hold the visual checklist. A one-off edit, quick fix or single question stays direct.",
  "instruction-writing":
    "Use when writing, changing or reviewing text that a model will read: prompts, system prompts, skills and their descriptions, agent and subagent instructions, AGENTS.md or CLAUDE.md files, workflow guidance, and the briefs given to other agents. Holds the writing rules for that text and the briefing workflow for individual assignments. Not for code comments or documentation written for people.",
  "mobile-design":
    "Use when building, changing or reviewing an iOS, iPadOS or Android app: screen layout, touch targets, gestures, safe areas, navigation and accessibility on phone and tablet. Holds the mobile checklist and visual acceptance criteria for each OS, judged on captures at the required sizes. A responsive website is web-design and a native desktop app is desktop-design.",
  "state-mode":
    "Use before a clone's first Intent, and when resuming or handing off work, to choose and record where HolyAgent's persistent task state lives (a separate state branch, the work branches or local only) and to keep Intents and Assignments durable across sessions and harnesses. It covers where state is stored, not what an Intent contains.",
  "tui-design":
    "Use when building, changing or reviewing a terminal UI or interactive command-line tool: full-screen layout, keyboard navigation and focus, resize, color and glyph handling, accessibility and piped output. Holds the terminal checklist, judged on text and image frames of the running program. A graphical app is web-design, desktop-design or mobile-design.",
  "user-busy":
    "Use when the user says they are away, unavailable or busy, or asks not to be interrupted or asked questions. Keeps authorized work moving without questions: settles each decision on the recommended default, parks actions that need their approval, and records every default, parked action and blocker for their return.",
  "web-design":
    "Use when building, changing or reviewing a website or web app: page layout, responsive behavior, components, forms, navigation, semantics and accessibility. Holds the web checklist and visual acceptance criteria, judged on the rendered page at each size and state. A phone or tablet app is mobile-design, a native desktop app is desktop-design and a terminal app is tui-design.",
}

/** Fill the owned frontmatter placeholder without changing family-specific skill content. */
export function withCatalogDescription(name: string, source: string): string {
  const description = SKILL_DESCRIPTIONS[name]
  const marker = /^---\r?\nname: ([\w-]+)\r?\ndescription: "@catalog"\r?$/m
  if (description === undefined || marker.exec(source)?.[1] !== name)
    throw new Error(`Missing catalog description or frontmatter marker for ${name}`)
  return source.replace(marker, (_match, owned: string) =>
    ["---", `name: ${owned}`, `description: ${JSON.stringify(description)}`].join("\n"),
  )
}
