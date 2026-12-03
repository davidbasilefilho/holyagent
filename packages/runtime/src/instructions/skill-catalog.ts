/** Discovery descriptions shared by every integration. Skill bodies may be tailored to a family. */
export const SKILL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  babysit:
    "Use after pushing commits that trigger CI, opening or updating a pull request, or merging one. Follow CI and reviews, resolve actionable failures and feedback, and verify required checks and expected outputs after an authorized merge.",
  "desktop-design":
    "Design or review the layout, interaction, and accessibility of a desktop app on Windows, macOS, or GNOME. Use when working on a native desktop surface rather than a web page.",
  "dev-server":
    "Start or reuse one capturable render target when visual work needs a running web build, a terminal UI, a desktop app, or an Android or iOS app. Record how to reach and stop it or which prerequisite is missing.",
  "documentation-lookup":
    "Resolve the library and version, retrieve authoritative references, and report gaps when a task depends on a library API, tool behavior, or version-specific documentation.",
  "evidence-judging":
    "Judge whether a blocking review, conflicting research claim, public-facing draft, or design verdict is supported before accepting or rejecting it.",
  hillclimb:
    "Improve a measurable or visual outcome iteratively by testing small reversible changes against a repeatable baseline and retaining only verified gains. Use for optimization or design iteration, not a one-off edit.",
  "holyagent-workflow":
    "Preserve the user's conditions, plan ownership, delegate independent work when available, and verify results. Use when a request involves comparison, steering, multiple owners, or material risk.",
  "instruction-writing":
    "Write or review prompts, skills, agent instructions, and workflow guidance when changing model-facing behavior. Use the briefing workflow for individual assignments.",
  "mobile-design":
    "Design or review layouts, touch interactions, and accessibility for an iOS, iPadOS, or Android app. Use for phone and tablet experiences.",
  "performance-iteration":
    "Measure and compare latency, throughput, resource use, or another performance target under controlled conditions when an improvement claim needs a reproducible benchmark.",
  "state-mode":
    "Choose and record where persistent task state lives before a clone's first Intent or when recovering a handoff. Use these rules to preserve Intents and Assignments across sessions.",
  "tui-design":
    "Design or review terminal layout, keyboard navigation, accessibility, and piped output when changing a terminal UI or interactive command-line tool.",
  "user-busy":
    "Continue authorized work without questions when the user says they are unavailable or asks not to be interrupted. Record decisions that still need their input.",
  "visual-judging":
    "Inspect rendered evidence, distinguish material defects from preference, and decide acceptance when work changes a web, terminal, desktop, or mobile surface. Use before visual review or repair.",
  "web-design":
    "Design or review responsive layout, interaction, semantics, and accessibility when changing a website or web app. Use visual judging to verify the rendered result.",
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
