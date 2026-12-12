/** Discovery descriptions shared by every integration. Skill bodies may be tailored to a family. */
export const SKILL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  babysit:
    "Use when a finished change must reach its destination, and right after pushing it, opening or updating its pull request, or merging it, without waiting to be asked. Proves the change, opens the pull request and brings it to merge-ready, following its automated checks and reviews, and takes over a pull request someone else opened with credit to its author. It merges only when the user's words authorize it, then confirms that the merge produced what was expected, such as a release or package. Not for running tests while the change is still being written.",
  "desktop-design":
    "Use when building, changing, polishing or reviewing a native desktop app on Windows, macOS or GNOME, or one on another desktop or built with a cross-platform toolkit: window layout and resizing, composition and spacing, menus and toolbars, keyboard and pointer interaction, theming and accessibility, including a request to improve any of these. Holds the desktop checklist and the named quality axes a visual iteration judges, on captures that keep the native window chrome. A website is web-design, a terminal app is tui-design and a phone or tablet app is mobile-design.",
  "dev-server":
    "Use when visual work needs something running to look at: a web build or served static site, a terminal UI, a desktop app, or an Android or iOS app. Starts or reuses one capturable render target per platform for the whole piece of visual work, and records how to reach and stop it or which prerequisite is missing. It runs the target; the platform design skills hold the checklist to judge it by.",
  hillclimb:
    'Use when work is judged against a baseline over several trials (optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate), including a stated target on a measurable outcome (a time, size or count) or a request to make something faster or smaller, without waiting to be asked, and whenever the user names it ("hillclimb", "iterate") or asks to improve something, briefly or by naming qualities, which it expands into full criteria and separate goals without asking the user. Fixes the criterion and the check first, then tries small reversible changes and keeps only what the same kind of evidence shows is better, whether results are measured or observed; a domain reference or technique loads only when it applies. Serves an agent iterating alone or orchestrating others, inside HolyAgent or not. Not for ordinary building, fixing, writing or research, or a single change and check, which stay direct. It holds the iteration loop; the platform design skills hold the visual checklist.',
  "instruction-writing":
    "Use when writing, changing, reviewing or auditing text that a model will read, for any harness or project: prompts, system prompts, skills and their descriptions, agent and subagent instructions, AGENTS.md or CLAUDE.md files, workflow guidance, and the briefs given to other agents. Holds the writing rules for that text and the audit criteria, friction such as word or token tracking and mandatory steps without gain included. Not for code comments or documentation written for people.",
  methods:
    "Use when an Assignment needs the method of its kind of work: debugging an unknown cause; code, test, security or requirements review; a mechanical change, refactor or integration; an operational task, render target or validation run; a documentation question, research, or locating, mapping or tracing code; a library fact that may have changed; building or reviewing a rendered interface; writing instruction text or reviewing an artifact. Holds one short reference per kind and the router to it, read only for the kind that applies. Not for the root's own coordination.",
  "mobile-design":
    "Use when building, changing, polishing or reviewing an iOS, iPadOS or Android app: screen layout, composition and spacing, touch targets, gestures, safe areas, navigation, reactive data and accessibility on phone and tablet, including a request to improve any of these. Holds the mobile checklist and the named quality axes a visual iteration judges for each OS, on captures at the required sizes. A responsive website is web-design and a native desktop app is desktop-design.",
  "state-mode":
    "Use before a clone's first Intent, when resuming or handing off work, and when an Intent or Assignment record needs a change or the state branch needs carrying to or from the remote: to choose and record where HolyAgent's persistent task state lives (a separate state branch, the work branches or local only) and to keep Intents and Assignments durable and current across sessions and harnesses through the CLI's edit and sync commands, never by hand. It covers where state is stored and how it is kept, not what an Intent contains.",
  "tui-design":
    "Use when building, changing, polishing or reviewing a terminal UI or a command-line tool's terminal output, interactive or not: full-screen layout and spacing, keyboard navigation and focus, resize, color and glyph handling, accessibility and piped output, including a request to improve any of these. Holds the terminal checklist and the named quality axes a visual iteration judges, on text and image frames of the running program. A graphical app is web-design, desktop-design or mobile-design.",
  "user-busy":
    "Use when the user says they are away, unavailable or busy, or asks not to be interrupted or asked questions. Keeps authorized work moving without questions: settles each decision on the recommended default, parks actions that need their approval, and records every default, parked action and blocker for their return.",
  "web-design":
    "Use when building, changing, polishing or reviewing a website or web app: page layout, composition, distribution and spacing, responsive behavior, components, forms, navigation, interactivity, optimistic and reactive data, semantics and accessibility for keyboard, pointer and screen reader, including a request to improve any of these. Holds the web checklist and the named quality axes a visual iteration judges, on the rendered page at each size and state. A phone or tablet app is mobile-design, a native desktop app is desktop-design and a terminal app is tui-design.",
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
