# The skills HolyAgent ships

Skills are on-demand instruction modules loaded when a situation matches their description. Every skill has one source under `packages/runtime/src/instructions/shared/skills/`, registered in `OWNED_SKILLS` (`packages/runtime/src/instructions/skills.ts`), with discovery descriptions in `packages/runtime/src/instructions/skill-catalog.ts`.

## Editing a skill

1. Edit the source under `packages/runtime/src/instructions/shared/skills/` following [instruction text rules](development.md#instruction-text).
2. Update discovery wording in `packages/runtime/src/instructions/skill-catalog.ts` (and `when` in `OWNED_SKILLS` if the trigger changed).
3. Run `mise run build` and inspect generated copies across hosts.

Skills may include `references/` (read conditionally) and `scripts/` (deterministic helpers). `packages/runtime/src/instructions/distribution.ts` fails the build on any missing, extra, or drifted skill file across Claude Code, Pi, and Codex.

## Skill inventory

**Standalone skills** work without the root, specialists, CLI, or `.holyagent/` state; **root-internal skills** require HolyAgent's orchestration or state (default for any new skill until assigned a category):

| Skill                                       | Distribution             | Purpose                                                                     |
| ------------------------------------------- | ------------------------ | --------------------------------------------------------------------------- |
| `common-design`, `gui-design`, `tui-design` | standalone (`design`)    | Shared and platform-specific interface design and capture review standards  |
| `dev-server`                                | standalone (`design`)    | Coordinating one shared capturable render target per platform               |
| `hillclimb`                                 | standalone (`iteration`) | Iterative improvement loop against a baseline with keep-or-revert verdicts  |
| `delivery`                                  | standalone (`delivery`)  | Branch, commit, PR, CI/review follow-up, merge, and post-merge verification |
| `instruction-writing`                       | standalone (`prompting`) | Writing, trimming, and auditing model-facing instructions                   |
| `orchestration`                             | root-internal            | Assignment briefs, dispatch, routing, parallel budgets, workflows, council  |
| `catch-up`                                  | root-internal            | Reconciling open Intents, PRs, and worktrees against real repo state        |
| `update`                                    | root-internal            | Saving active work and updating enabled integrations safely                 |
| `state-mode`                                | root-internal            | Choosing, switching, and syncing `branch`, `work`, or `local` state mode    |
| `methods`                                   | root-internal            | Specialist procedures (`references/` per review, visual, ops, validation)   |
| `documentation-lookup`                      | root-internal            | Version-pinned external library/tool lookups via `ctx7` or vendor docs      |
| `t3code-design`                             | root-internal            | Inline HTML/SVG visuals in T3 Code threads (`html_preview` + `html_render`) |

`setup` is a Claude-Code-only plugin skill (`packages/integrations/claude/src/setup-skill.md`). No skill sets `disable-model-invocation` (enforced by `plugin.test.ts`). Rules needed on every turn stay in the root prompt (or `AGENTS.md` on Codex), not in a skill.

## Host packaging

| Host        | Family                                                   | Package path                              |
| ----------- | -------------------------------------------------------- | ----------------------------------------- |
| Claude Code | `claude-5.6`                                             | `skills/<name>/SKILL.md` (with `setup`)   |
| Pi & T3     | `kimi-k3.1`, `gpt-6`, `gpt-6.2`, `minimax-m4`, `glm-5.4` | `skills/<family>/<name>/SKILL.md`         |
| Codex       | `gpt-6.2`                                                | `skills/<name>/SKILL.md` in native plugin |
| Antigravity | `gemini-4`                                               | Written by `holyagent setup agy`          |

## Standalone skills

Categories (`design`, `iteration`, `delivery`, `prompting`) live in `SKILL_CATEGORIES` (`packages/runtime/src/instructions/skills.ts`):

| Host        | Artifact                                                   | Build output                                    | Install guide                                                               |
| ----------- | ---------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------- |
| Claude Code | Four category plugins in the HolyAgent marketplace         | `packages/integrations/claude/dist/<category>/` | [Claude Code](../install/claude-code.md#standalone-skills)                  |
| Codex       | Four category plugins in `holyagent` and `holyagent-local` | `packages/integrations/codex/dist/<category>/`  | [Native Codex](../install/codex-native.md#standalone-plugins-without-setup) |
| Pi          | Single npm package `pi-holyagent-skills` (all 7 skills)    | `packages/integrations/pi/dist-standalone/`     | [T3 Code with Pi](../install/t3-pi.md#standalone-skills-package)            |

### Variant markers and checks

Standalone skill sources mark differences inline or by block:

- `<!-- holyagent-only --> ... <!-- /holyagent-only -->`: kept only in the full HolyAgent package (root, specialists, Intents, Assignments, CLI, `state-mode`).
- `<!-- standalone-only --> ... <!-- /standalone-only -->`: neutral replacement for standalone packages (plain Git/questions, no state records).

`forVariant` (`skills.ts`) strips the inactive branch and rejects stray, nested, or unclosed markers. `checkStandaloneSkills` fails the build if standalone output still mentions HolyAgent, roots, specialists, Intents, Assignments, or cross-plugin skills, and `scripts/standalone-parity.test.ts` verifies identical coverage across hosts.
