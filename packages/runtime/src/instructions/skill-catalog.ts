/** Discovery descriptions shared by every integration. Skill bodies may be tailored to a family. */
export const SKILL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  babysit:
    "Use after pushing commits that trigger CI, opening or updating a pull request, or merging one. Follow CI and reviews, resolve actionable failures and feedback, and verify required checks and expected outputs after an authorized merge.",
  "desktop-design":
    "Design or review the layout, interaction, and accessibility of a desktop app on Windows, macOS, or GNOME. Use when working on a native desktop surface rather than a web page.",
  "dev-server":
    "Start or reuse one capturable render target when visual work needs a running web build, a terminal UI, a desktop app, or an Android or iOS app. Record how to reach and stop it or which prerequisite is missing.",
  hillclimb:
    "Use when a task is multi-step work to build, fix, improve, research, write or coordinate others toward an outcome that can be checked against explicit criteria: a measured metric (latency, size, score), a check that passes or fails (test, reproduction, exploit), a rubric or reference comparison (visual design, writing, answers against sources) or behavior observed through the real entry point. Locks the criteria first, including the user's own, then iterates in small reversible steps against a baseline, keeping only what the same kind of evidence supports with guardrails held. Not for a one-off edit, quick fix or single question.",
  "instruction-writing":
    "Write or review prompts, skills, agent instructions, and workflow guidance when changing model-facing behavior. Use the briefing workflow for individual assignments.",
  "mobile-design":
    "Design or review layouts, touch interactions, and accessibility for an iOS, iPadOS, or Android app. Use for phone and tablet experiences.",
  "state-mode":
    "Choose and record where persistent task state lives before a clone's first Intent or when recovering a handoff. Use these rules to preserve Intents and Assignments across sessions.",
  "tui-design":
    "Design or review terminal layout, keyboard navigation, accessibility, and piped output when changing a terminal UI or interactive command-line tool.",
  "user-busy":
    "Continue authorized work without questions when the user says they are unavailable or asks not to be interrupted. Record decisions that still need their input.",
  "web-design":
    "Design or review responsive layout, interaction, semantics, and accessibility when changing a website or web app. Verify the rendered result against the platform’s visual acceptance criteria.",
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
