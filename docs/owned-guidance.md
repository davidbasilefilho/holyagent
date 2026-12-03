# Owned guidance

HolyAgent packages situational guidance under `guidance/<family>/<name>/SKILL.md`. Generated root and specialist prompts contain the relevant paths and triggers; read a file when its situation arises. The root delegates library-documentation lookup. The guidance is role-appropriate routing, not an access-control boundary. User and third-party skills remain available under the host's normal discovery and permissions.

The former HolyAgent skill entries, including `/holyagent:visual-judging`, are no longer advertised as plugin skills. Read the path in the generated router instead; for visual work the root includes the chosen platform file's absolute path in the specialist's criteria. Pi selects the installed provider's family. This change does not remove or modify separately installed user or third-party resources.

## Standalone skills

Each guidance body is either root-internal or standalone, set by `standalone: true` in `OWNED_GUIDANCE` (`packages/runtime/src/instructions/skills.ts`); an unmarked skill is root-internal, so a new skill stays private until someone vets it.

- **Standalone** (work without the root, the CLI or HolyAgent state): `hillclimb`, `documentation-lookup` and the platform design skills `web-design`, `mobile-design`, `desktop-design` and `tui-design`. The Claude build also ships each one as a plugin of its own in the HolyAgent marketplace, under `packages/integrations/claude/dist/standalone/<name>/` (a manifest and `skills/<name>/SKILL.md`, no agents, hooks, settings or scripts). See [Claude Code](install/claude-code.md#standalone-skills).
- **Root-internal** (they name the root, its specialists, Intents and Assignments or the CLI): `babysit`, `dev-server`, `evidence-judging`, `instruction-writing`, `performance-iteration`, `state-mode`, `user-busy` and `visual-judging`. They stay under `guidance/`, routed to the roles as before.

The root keeps the unchanged sources and its own `guidance/` copies. A standalone copy is derived from the same source: the few sentences that name roles or root-internal skills are replaced by neutral wording (`STANDALONE_REWRITES`), the build fails when a replaced sentence is gone from the source, and it fails when a standalone skill still names a role, the root, the CLI or a root-internal skill (`ROOT_DEPENDENCY`). Edit a source sentence that has a rewrite, and the build tells you to update the pair.

Setup no longer runs `ctx7 setup --cli --claude`; it installs the CLI as before. Existing Context7 skills, rules and credentials are left alone. Manage older external installations yourself. `doctor` checks whether the CLI is available, not whether authentication or the remote service is ready. The owned documentation-lookup guidance also permits primary documentation and user-selected providers.

Context7 command syntax was checked against the [ctx7 0.11.1 package README](https://registry.npmjs.org/ctx7/-/ctx7-0.11.1.tgz), examples under “Search for a library” and “Fetch documentation”; use `ctx7 --help` for the installed version.

Pi's SDK resource loader fixture exercises generated package paths with an unrelated user skill. It is not a live Pi child session. Claude's documented default plugin skill folder is `skills/`; the root plugin's `skills/` holds only the user-invoked `setup` skill (`disable-model-invocation`, so it adds no description to a session), and the owned guidance stays private under `guidance/`. The [plugin reference](https://code.claude.com/docs/en/plugins-reference#environment-variables) documents plugin-root substitution in agent content. No live Claude or model session is exercised, and host-native per-role discovery filtering is not claimed.
