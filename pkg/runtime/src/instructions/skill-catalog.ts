/** The description of each skill, which every integration publishes and a model finds the skill by. */
export const SKILL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "3d-design":
    "Build and refine 3D models, characters, scenes, and animation in Blender, Three.js, or a game engine. Open when creating, editing, or reviewing 3D assets or spatial scenes, alongside `common-design` for general visual review.",
  "catch-up":
    "Bring HolyAgent Intents, pull requests, and work trees back in line with the live repository and forge, then continue with what remains. Open this to catch up on a project after other sessions or people have changed it.",
  "commits-and-pull-requests":
    "Rules for commits, branches, pull requests, merges, and releases. Open this skill before committing, pushing, opening or updating a pull request, working with stacked pull requests, or deleting merged branches.",
  "common-design":
    "Taste, interaction judgment, and visual review standards for everything a person sees or uses on the web, desktop, phone, or terminal. Open whenever designing, changing, or reviewing an interface, together with `gui-design` or `tui-design`.",
  "documentation-lookup":
    "Look up documentation for outside libraries, tools, and services at the exact version the project uses. Open this skill when you need to check an external dependency's API, options, or behaviour.",
  "gui-design":
    "Platform-specific UI rules and visual checks for web, desktop, and phone apps. Open this alongside `common-design` when designing or reviewing graphical interfaces.",
  hillclimb:
    "Make something demonstrably better by comparing trials against a starting point. Open this skill when only comparison shows what helps, not when building or fixing something once.",
  "instruction-writing":
    "Principles for writing and updating text that agents read. Open when writing or revising instructions, skills, briefs, records, or command output, help, and error messages.",
  "project-records":
    "Covers how HolyAgent stores, syncs, and filters project records (Intents, Assignments, and saved hillclimbs). Open before creating an Intent in a repository without a mode, changing or syncing record storage, or writing records and local notes.",
  "running-specialists":
    "Dispatch, launch, close, and reconcile specialist Assignments with `holyagent-cli`, and run heavy commands under leases. Open this skill when giving work to specialists, closing their results, or checking running Assignments after a restart or compaction.",
  "t3code-design":
    "Design HTML visuals rendered inside a T3 Code thread on desktop and phone. Open this skill with `common-design` when drawing a visual reply with `html_render`; use chart skills only for form, data, and colour checks.",
  "tui-design":
    "Design and verification standards for terminal interfaces and command-line programs. Open alongside `common-design` when building or modifying a terminal interface or command-line tool.",
  update:
    "Updates HolyAgent across installed hosts, preserving open session state and closing sessions safely afterwards. Open this skill when asked to update HolyAgent or when a newer version is noticed.",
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
