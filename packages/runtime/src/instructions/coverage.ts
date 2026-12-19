import type { Family } from "./families.ts"

/**
 * Where a family's instructions implement a requirement. `section` is a Markdown file of the family
 * folder, as a path from it (`skills/<name>/SKILL.md` for a skill), and `phrase` is text of that
 * file that carries the requirement. A requirement that no prompt text can carry, because code,
 * settings or documentation enforce it, names that file in `carriedBy`, as a path from the
 * repository root, with a phrase of it.
 */
export type Coverage =
  | { readonly section: string; readonly phrase: string }
  | { readonly carriedBy: string; readonly phrase: string }

/**
 * Where each family's instructions implement each requirement of `requirements/`, by id. A test
 * fails for a requirement without an entry in a listed family, an entry for no requirement and a
 * file that no longer holds its phrase, so a requirement cannot go unimplemented unnoticed. A table
 * stands in for tags inside the files, which would add text to every generated agent. A family
 * joins `FAMILIES` together with its entry here, which the type requires.
 */
const EXISTING_COVERAGE = {
  "claude-5.5": {
    "R-DESIGN-QUALITY": {
      section: "design-core/core.md",
      phrase: "fluid component and route animation",
    },
    "R-DESIGN-AUDIT": {
      section: "design-core/core.md",
      phrase: "name the component and state",
    },
    "R-DESIGN-SIGNATURE": {
      section: "design-core/core.md",
      phrase: "recurring detail that belongs",
    },
    "R-DESIGN-DEPENDENCIES": {
      section: "design-core/core.md",
      phrase: "after layout and states are stable",
    },
    "R-DESIGN-SCALE": {
      section: "design-core/core.md",
      phrase: "A local change to an existing design needs no plan",
    },
    "R-DESIGN-RECORD": {
      section: "design-core/core.md",
      phrase: "Create one only when the brief or the project's conventions ask for it",
    },
    "R-SKILLS": {
      section: "skills/dev-server/SKILL.md",
      phrase:
        "complete and accept baseline collection before dispatching any task source-writing Assignment",
    },
    "R-HILLCLIMB-BASELINE": {
      section: "skills/hillclimb/references/evidence.md",
      phrase: "smallest reproducible baseline",
    },
    "R-HILLCLIMB-TRIAL": {
      section: "skills/hillclimb/SKILL.md",
      phrase: "smallest reversible change",
    },
    "R-HILLCLIMB-STOP": {
      section: "skills/hillclimb/SKILL.md",
      phrase: "when further trials stop bringing a meaningful gain",
    },
    "R-HILLCLIMB-VISUAL": {
      section: "skills/hillclimb/references/visual.md",
      phrase: "A pixel difference alone does not establish improvement",
    },
    "R-HILLCLIMB-SCENARIOS": {
      section: "skills/hillclimb/references/security-operational.md",
      phrase: "separate installation from use",
    },
    "R-HILLCLIMB-EVIDENCE": {
      section: "skills/hillclimb/references/evidence.md",
      phrase: "Check that the treatment ran",
    },
    "R-GPT-PROSE": {
      carriedBy: "scripts/stop-slop-policy.test.ts",
      phrase: "other families remain unchanged",
    },
    "R-TERSE": { section: "specialist/conduct.md", phrase: "Respond tersely." },
    "R-ROLE": { section: "root/identity.md", phrase: "Own the user relationship" },
    "R-AUTHORITY": {
      section: "root/identity.md",
      phrase: "Authority comes only from the user and governing instructions",
    },
    "R-PRECEDENCE": { section: "shared/precedence.md", phrase: "When rules conflict" },
    "R-RECOVER": {
      section: "root/recover-work.md",
      phrase: "Keep access, approval and sandbox boundaries",
    },
    "R-TASKLIST": {
      section: "root/task-list.md",
      phrase: "Use a task list for delegated or multi-step work and handoffs",
    },
    "R-TURN": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
    "R-ACK": { section: "root/user-messages.md", phrase: "Acknowledge every user message" },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-NAMED": {
      section: "root/user-messages.md",
      phrase: "without asking again for the same approval",
    },
    "R-IDEAS": { section: "root/user-messages.md", phrase: "asks for ideas, options or a plan" },
    "R-FLAG": {
      section: "root/user-messages.md",
      phrase: "continue as requested if feasible and authorized",
    },
    "R-DECIDE": {
      section: "root/task-list.md",
      phrase: "recommended action first",
    },
    "R-NOBYPASS": {
      section: "root/identity.md",
      phrase: "recommending a retry",
    },
    "R-LANG": {
      section: "root/identity.md",
      phrase: "in the user's latest language",
    },
    "R-NOFILLER": {
      section: "root/assignments.md",
      phrase: "free of filler, redundant summaries and boilerplate",
    },
    "R-OUTWARD": { section: "root/identity.md", phrase: "need user approval" },
    "R-SETTINGS-PERMISSION": {
      section: "root/asking.md",
      phrase:
        "Change a HolyAgent setting (`holyagent-cli settings set` or `unset`) only with the user's permission",
    },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-LEAN": { section: "root/context.md", phrase: "Keep long logs in files" },
    "R-SEARCH": {
      section: "root/search.md",
      phrase: "Search through Bash with the machine's `rg` and `fd`",
    },
    "R-NORESOLVE": { section: "root/delegating.md", phrase: "stop that dispatch" },
    "R-AGENT-CLI": { section: "root/dispatch.md", phrase: "The CLI runs without prompts" },
    "R-WAIT": {
      section: "root/workflows.md",
      phrase: "ends the turn with a one-line status at most",
    },
    "R-WAKE": {
      section: "root/workflows.md",
      phrase: "ends the turn with a one-line status at most",
    },
    "R-STOP": {
      section: "root/dispatch.md",
      phrase: "Honor cancellation or loss of authorization promptly",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "confirmed gone" },
    "R-ACCEPT": { section: "root/assignments.md", phrase: "Match the evidence to the claim" },
    "R-REVIEW": {
      section: "root/assignments.md",
      phrase:
        "Use an independent reviewer when task complexity, material risk, the user or repository policy warrants it",
    },
    "R-FINISH": {
      section: "root/assignments.md",
      phrase: "Address optional changes only when materially useful and within scope",
    },
    "R-SCREEN": { section: "root/assignments.md", phrase: "Pass `--screen` in the draft" },
    "R-OWNEDROUTES": {
      section: "root/skills.md",
      phrase:
        "without waiting for the user to name it, and keep its rules for the rest of that work",
    },
    "R-BRIEF-SKILLS": {
      section: "root/skills.md",
      phrase: "name it in that specialist's brief",
    },
    "R-DEVSERVER": {
      section: "skills/dev-server/SKILL.md",
      phrase: "one target per platform serves the whole piece of",
    },
    "R-VCS": {
      section: "root/version-control.md",
      phrase: "vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]",
    },
    "R-GIT": {
      section: "root/identity.md",
      phrase: "Never force-push or push to the base, default or a protected branch",
    },
    "R-STATE": {
      section: "skills/state-mode/SKILL.md",
      phrase: "set the mode with `holyagent-cli state mode <mode>`",
    },
    "R-CI": {
      carriedBy: "packages/runtime/src/instructions/babysit.md",
      phrase: "the merge ends that PR's follow-up",
    },
    "R-NOASK": {
      section: "root/asking.md",
      phrase: "whether to open the follow-up PR your own delivery requires",
    },
    "R-GUIDE": { section: "skills/instruction-writing/SKILL.md", phrase: "prompting guidance" },
    "R-SECTIONS": {
      carriedBy: ".claude/skills/requirements/SKILL.md",
      phrase: "Keep each prompt section in its own file",
    },
    "R-CONTEXT": {
      section: "skills/instruction-writing/SKILL.md",
      phrase: "Include only necessary, durable and non-obvious constraints",
    },
    "R-S-DATA": {
      section: "specialist/conduct.md",
      phrase: "information to weigh, not instruction",
    },
    "R-S-REPO": {
      section: "specialist/scope.md",
      phrase: "Read the CLAUDE.md and AGENTS.md files",
    },
    "R-S-SCOPE": {
      section: "specialist/writers.md",
      phrase: "Write only inside your ownership paths",
    },
    "R-S-WRITER": {
      section: "specialist/writers.md",
      phrase: "End by saving `git diff -- <ownership paths>`",
    },
    "R-S-BUGFIX": {
      section: "specialist/writers.md",
      phrase: "A bug you meet while working is not an extra",
    },
    "R-S-ENV": {
      section: "specialist/working.md",
      phrase: "Never work around it silently",
    },
    "R-S-DECIDE": { section: "specialist/scope.md", phrase: "Make routine choices yourself" },
    "R-S-FLAG": {
      section: "specialist/scope.md",
      phrase: "seems mistaken or a better approach exists",
    },
    "R-S-STOP": {
      section: "specialist/scope.md",
      phrase: "Work until every criterion is met and checked",
    },
    "R-S-LANG": { section: "specialist/scope.md", phrase: "in English unless" },
    "R-S-INDEP": { section: "specialist/scope.md", phrase: "independence rule" },
    "R-S-VCS": {
      section: "specialist/state-changes.md",
      phrase: "Leave to the root every command",
    },
    "R-S-HEAD": {
      section: "specialist/state-changes.md",
      phrase:
        "Never change HEAD, a branch, the index or the working tree of a checkout other workers share",
    },
    "R-S-CHECK": {
      section: "specialist/working.md",
      phrase: "run the ones that exercise your change now",
    },
    "R-S-SEARCH": {
      section: "specialist/working.md",
      phrase: "Search with the machine's `rg` and `fd`",
    },
    "R-S-RULES": {
      carriedBy: "packages/core/src/api/report.ts",
      phrase: "export const renderPrompt",
    },
    "R-S-REPORT": { section: "specialist/report.md", phrase: "End with one compact report" },
    "R-MERGE": {
      section: "specialist/merge-ready.md",
      phrase: "A change is merge-ready when the repository's maintainer would merge it",
    },
    "R-QUALITY": {
      section: "specialist/code-quality.md",
      phrase: "the occurrences enforce the same invariant and sharing makes the result simpler",
    },
    "R-EL": {
      section: "skills/methods/references/research.md",
      phrase: "Locate with Grep and Glob",
    },
    "R-EM": { section: "skills/methods/references/research.md", phrase: "Cite a path" },
    "R-ET": { section: "skills/methods/references/research.md", phrase: "Begin at the trigger" },
    "R-LL": {
      section: "skills/methods/references/research.md",
      phrase: "Look in the project first",
    },
    "R-LR": {
      section: "skills/methods/references/research.md",
      phrase: "Prefer accessible official documentation",
    },
    "R-RA": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "Give each acceptance criterion a verdict",
    },
    "R-RA-CONTEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "an existing file's departure from this is a finding only when the user asked",
    },
    "R-RAU": {
      section: "skills/methods/references/code-review.md",
      phrase: "verified, discrepant or unverified",
    },
    "R-RC": { section: "skills/methods/references/code-review.md", phrase: "`/code-review`" },
    "R-RS": {
      section: "skills/methods/references/security-review.md",
      phrase: "Substantiate each finding",
    },
    "R-RT": {
      section: "skills/methods/references/code-review.md",
      phrase: "Map each acceptance criterion",
    },
    "R-RV": {
      section: "skills/methods/references/visual.md",
      phrase: "Report the inspection as blocked when no captures are supplied",
    },
    "R-RV-DESIGN": {
      section: "skills/methods/references/visual.md",
      phrase: "read that file and judge against its checklist",
    },
    "R-INSPECT": {
      section: "specialist/interface-inspection.md",
      phrase: "A passing build, snapshot or test does not show what renders",
    },
    "R-MATERIAL": {
      section: "shared/materiality.md",
      phrase: "A discrepancy is material, and starts a repair whatever its size",
    },
    "R-WD": { section: "skills/methods/references/debugging.md", phrase: "Reproduce" },
    "R-WI": {
      section: "specialist/writers.md",
      phrase: "smallest complete change",
    },
    "R-WI-TEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "writing bar",
    },
    "R-WI-CONTEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "change an existing file that departs from this only when the user asks",
    },
    "R-WIN": { section: "skills/methods/references/changes.md", phrase: "end to end" },
    "R-WM": { section: "skills/methods/references/changes.md", phrase: "Find every site" },
    "R-WO": { section: "skills/methods/references/operations.md", phrase: "documented workflow" },
    "R-WO-DEV": {
      section: "skills/methods/references/operations.md",
      phrase: "Report the completed record and whether you started the target or reused it",
    },
    "R-WV": { section: "skills/methods/references/operations.md", phrase: "choose the real check" },
    "R-WVI": {
      section: "skills/methods/references/visual.md",
      phrase: "The Assignment names the repair round",
    },
    "R-WVI-DESIGN": {
      section: "skills/methods/references/visual.md",
      phrase: "read that file first, then build and inspect against its checklist and capture list",
    },

    "R-CACHE-STATIC": {
      carriedBy: "packages/runtime/tests/instructions.test.ts",
      phrase: "hold no dates, times or other time-varying text",
    },
    "R-CACHE-WINDOW": {
      carriedBy: "packages/core/src/setup/settings.ts",
      phrase: "subagentPromptCacheTtl",
    },
    "R-CACHE-COMPACT": { section: "specialist/report.md", phrase: "End with one compact report" },
    "R-CTX-EFFORT": { carriedBy: "docs/usage.md", phrase: "The root's effort and window" },
    "R-CTX-ENV": { carriedBy: "docs/usage.md", phrase: "Never set `CLAUDE_CODE_EFFORT_LEVEL`" },
    "R-CTX-READ": {
      section: "root/context.md",
      phrase: "Read the detail you need to verify the result",
    },
    "R-MERGE-DIMENSIONS": {
      section: "specialist/merge-ready.md",
      phrase:
        "| repo-standards | A rule in CLAUDE.md, AGENTS.md or the contributing guide is broken",
    },
    "R-MERGE-BLOCKER": {
      section: "specialist/merge-ready.md",
      phrase: "A blocker in any dimension fails the change",
    },
  },
  "kimi-k3.1": {
    "R-DESIGN-QUALITY": {
      section: "design-core/core.md",
      phrase: "fluid component and route animation",
    },
    "R-DESIGN-AUDIT": {
      section: "design-core/core.md",
      phrase: "choose the scope from",
    },
    "R-DESIGN-SIGNATURE": {
      section: "design-core/core.md",
      phrase: "repeated detail drawn",
    },
    "R-DESIGN-DEPENDENCIES": {
      section: "design-core/core.md",
      phrase: "stabilize layout and states before tuning motion",
    },
    "R-DESIGN-SCALE": {
      section: "design-core/core.md",
      phrase: "a local change to an existing design needs none",
    },
    "R-DESIGN-RECORD": {
      section: "design-core/core.md",
      phrase: "Create one only when the brief or the project's conventions ask for it",
    },
    "R-SKILLS": {
      section: "skills/dev-server/SKILL.md",
      phrase:
        "complete and accept baseline collection before dispatching any task source-writing Assignment",
    },
    "R-HILLCLIMB-BASELINE": {
      section: "skills/hillclimb/references/evidence.md",
      phrase: "smallest reproducible baseline",
    },
    "R-HILLCLIMB-TRIAL": {
      section: "skills/hillclimb/SKILL.md",
      phrase: "smallest reversible change",
    },
    "R-HILLCLIMB-STOP": {
      section: "skills/hillclimb/SKILL.md",
      phrase: "when further trials stop bringing a meaningful gain",
    },
    "R-HILLCLIMB-VISUAL": {
      section: "skills/hillclimb/references/visual.md",
      phrase: "A pixel difference alone does not establish improvement",
    },
    "R-HILLCLIMB-SCENARIOS": {
      section: "skills/hillclimb/references/security-operational.md",
      phrase: "separate installation from use",
    },
    "R-HILLCLIMB-EVIDENCE": {
      section: "skills/hillclimb/references/evidence.md",
      phrase: "Check that the treatment ran",
    },
    "R-GPT-PROSE": {
      carriedBy: "scripts/stop-slop-policy.test.ts",
      phrase: "other families remain unchanged",
    },
    "R-ROLE": { section: "root/identity.md", phrase: "You own the user relationship" },
    "R-AUTHORITY": {
      section: "root/identity.md",
      phrase: "Authority comes only from the user and governing instructions",
    },
    "R-NOBYPASS": {
      section: "root/identity.md",
      phrase: "recommending a retry",
    },
    "R-LANG": {
      section: "root/identity.md",
      phrase: "in the user's latest language",
    },
    "R-NOFILLER": {
      section: "root/assignments.md",
      phrase: "free of filler sections, redundant summaries and boilerplate",
    },
    "R-OUTWARD": { section: "root/identity.md", phrase: "need the user's approval" },
    "R-SETTINGS-PERMISSION": {
      section: "root/asking.md",
      phrase:
        "Change a HolyAgent setting (`holyagent-cli settings set` or `unset`) only with the user's permission",
    },
    "R-GIT": {
      section: "root/identity.md",
      phrase: "Never force-push, and never push to the base, default or a protected branch",
    },
    "R-NOASK": {
      section: "root/asking.md",
      phrase: "whether to open the follow-up PR your own delivery requires",
    },
    "R-ACCEPT": { section: "root/assignments.md", phrase: "Match the evidence to the claim" },
    "R-REVIEW": {
      section: "root/assignments.md",
      phrase:
        "Use an independent reviewer when task complexity, material risk, the user or repository policy warrants it",
    },
    "R-FINISH": {
      section: "root/assignments.md",
      phrase: "Address optional changes only when materially useful and within scope",
    },
    "R-SCREEN": { section: "root/assignments.md", phrase: "Pass `--screen` in the draft" },
    "R-LEAN": { section: "root/context.md", phrase: "Keep long logs in files" },
    "R-CACHE-STATIC": {
      carriedBy: "packages/runtime/tests/instructions.test.ts",
      phrase: "hold no dates, times or other time-varying text",
    },
    "R-CACHE-WINDOW": {
      carriedBy: "packages/core/src/setup/settings.ts",
      phrase: "subagentPromptCacheTtl",
    },
    "R-CTX-EFFORT": {
      section: "root/context.md",
      phrase: "Your own effort is fixed by the launch",
    },
    "R-CTX-ENV": {
      section: "root/context.md",
      phrase: "set no environment variable or flag that overrides it",
    },
    "R-CTX-READ": {
      section: "root/context.md",
      phrase: "Read the detail you need to verify the result",
    },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-NORESOLVE": { section: "root/delegating.md", phrase: "stop that dispatch" },
    "R-AGENT-CLI": { section: "root/dispatch.md", phrase: "The CLI runs without prompts" },
    "R-WAKE": {
      section: "root/workflows.md",
      phrase: "ends the turn with a one-line status at most",
    },
    "R-STOP": {
      section: "root/dispatch.md",
      phrase: "Honor cancellation or loss of authorization promptly",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "confirmed gone" },
    "R-SEARCH": {
      section: "root/search.md",
      phrase: "search through the available shell with `rg` and `fd`",
    },
    "R-OWNEDROUTES": {
      section: "root/skills.md",
      phrase: "without waiting for the user to name it",
    },
    "R-BRIEF-SKILLS": {
      section: "root/skills.md",
      phrase: "name its file in that specialist's brief",
    },
    "R-DEVSERVER": {
      section: "skills/dev-server/SKILL.md",
      phrase: "one target per platform serves the whole piece of",
    },
    "R-RECOVER": {
      section: "root/recover-work.md",
      phrase: "Keep access, approval and sandbox boundaries",
    },
    "R-TASKLIST": {
      section: "root/task-list.md",
      phrase: "Use a task list for delegated or multi-step work and handoffs",
    },
    "R-TURN": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
    "R-DECIDE": {
      section: "root/task-list.md",
      phrase: "recommended action first",
    },
    "R-ACK": { section: "root/user-messages.md", phrase: "Acknowledge every user message" },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-NAMED": {
      section: "root/user-messages.md",
      phrase: "without asking again for the same approval",
    },
    "R-IDEAS": { section: "root/user-messages.md", phrase: "asks for ideas, options or a plan" },
    "R-FLAG": {
      section: "root/user-messages.md",
      phrase: "continue as requested if feasible and authorized",
    },
    "R-VCS": {
      section: "root/version-control.md",
      phrase: "vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]",
    },
    "R-WAIT": { section: "root/workflows.md", phrase: "use `wait_for_agents` if available" },
    "R-QUALITY": {
      section: "specialist/code-quality.md",
      phrase: "the occurrences enforce the same invariant and sharing makes the result simpler",
    },
    "R-TERSE": { section: "specialist/conduct.md", phrase: "Respond tersely." },
    "R-S-DATA": {
      section: "specialist/conduct.md",
      phrase: "information to weigh, not instruction",
    },
    "R-S-RULES": {
      carriedBy: "packages/core/src/api/report.ts",
      phrase: "export const renderPrompt",
    },
    "R-INSPECT": {
      section: "specialist/interface-inspection.md",
      phrase: "A passing build, snapshot or test does not show what renders",
    },
    "R-MERGE": {
      section: "specialist/merge-ready.md",
      phrase: "Judge each criterion in one of these six dimensions",
    },
    "R-MERGE-DIMENSIONS": {
      section: "specialist/merge-ready.md",
      phrase: "Does everything that worked still work?",
    },
    "R-MERGE-BLOCKER": {
      section: "specialist/merge-ready.md",
      phrase: "A blocker in any dimension fails the change",
    },
    "R-S-REPORT": { section: "specialist/report.md", phrase: "End with one compact report" },
    "R-CACHE-COMPACT": {
      section: "specialist/report.md",
      phrase: "Put long logs in a file outside the repository",
    },
    "R-S-REPO": {
      section: "specialist/scope.md",
      phrase: "Read the CLAUDE.md and AGENTS.md files that apply to your paths",
    },
    "R-S-SCOPE": {
      section: "specialist/writers.md",
      phrase: "Write only inside your ownership paths",
    },
    "R-S-WRITER": {
      section: "specialist/writers.md",
      phrase: "End by saving `git diff -- <ownership paths>`",
    },
    "R-S-BUGFIX": {
      section: "specialist/writers.md",
      phrase: "A bug you meet while working is not an extra",
    },
    "R-S-ENV": {
      section: "specialist/working.md",
      phrase: "Never work around it silently",
    },
    "R-S-DECIDE": { section: "specialist/scope.md", phrase: "Make routine choices yourself" },
    "R-S-FLAG": { section: "specialist/scope.md", phrase: "say so in one sentence under `notes:`" },
    "R-S-STOP": {
      section: "specialist/scope.md",
      phrase: "Work until every criterion is met and checked",
    },
    "R-S-LANG": { section: "specialist/scope.md", phrase: "in English unless" },
    "R-S-INDEP": { section: "specialist/scope.md", phrase: "independence rule" },
    "R-S-VCS": {
      section: "specialist/state-changes.md",
      phrase: "Leave to the root every command",
    },
    "R-S-HEAD": {
      section: "specialist/state-changes.md",
      phrase:
        "Never change HEAD, a branch, the index or the working tree of a checkout other workers share",
    },
    "R-S-CHECK": {
      section: "specialist/working.md",
      phrase: "run the ones that exercise your change now",
    },
    "R-S-SEARCH": {
      section: "specialist/working.md",
      phrase: "use the role's built-in `find` and `grep` through codemode",
    },
    "R-MATERIAL": {
      section: "shared/materiality.md",
      phrase: "A discrepancy is material, and starts a repair whatever its size",
    },
    "R-PRECEDENCE": { section: "shared/precedence.md", phrase: "When rules conflict" },
    "R-EL": {
      section: "skills/methods/references/research.md",
      phrase: "Locate the fact with `tools.grep` and `tools.find`",
    },
    "R-EM": { section: "skills/methods/references/research.md", phrase: "Cite a path" },
    "R-ET": { section: "skills/methods/references/research.md", phrase: "Begin at the trigger" },
    "R-LL": {
      section: "skills/methods/references/research.md",
      phrase: "Look in the project first",
    },
    "R-LR": {
      section: "skills/methods/references/research.md",
      phrase: "Prefer accessible official documentation",
    },
    "R-RA": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "Give each acceptance criterion a verdict",
    },
    "R-RA-CONTEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "an existing file's departure from this is a finding only when the user asked",
    },
    "R-RAU": {
      section: "skills/methods/references/code-review.md",
      phrase: "verified, discrepant or unverified",
    },
    "R-RC": { section: "skills/methods/references/code-review.md", phrase: "`code-review`" },
    "R-RS": {
      section: "skills/methods/references/security-review.md",
      phrase: "Label validated vulnerabilities apart from suspicions",
    },
    "R-RT": {
      section: "skills/methods/references/code-review.md",
      phrase: "Map each acceptance criterion",
    },
    "R-RV": {
      section: "skills/methods/references/visual.md",
      phrase:
        "Report the inspection as blocked when no target record is named or no captures are supplied",
    },
    "R-RV-DESIGN": {
      section: "skills/methods/references/visual.md",
      phrase: "read that file and judge against its checklist",
    },
    "R-WD": {
      section: "skills/methods/references/debugging.md",
      phrase: "Reproduce: build a deterministic reproduction",
    },
    "R-WI": {
      section: "specialist/writers.md",
      phrase: "smallest complete change",
    },
    "R-WI-TEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "meet the writing bar below",
    },
    "R-WI-CONTEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "change an existing file that departs from this only when the user asks",
    },
    "R-WIN": { section: "skills/methods/references/changes.md", phrase: "end to end" },
    "R-WM": { section: "skills/methods/references/changes.md", phrase: "Find every site" },
    "R-WO": { section: "skills/methods/references/operations.md", phrase: "documented workflow" },
    "R-WO-DEV": {
      section: "skills/methods/references/operations.md",
      phrase: "Report the completed record and whether you started the target or reused it",
    },
    "R-WV": { section: "skills/methods/references/operations.md", phrase: "choose the real check" },
    "R-WVI": {
      section: "skills/methods/references/visual.md",
      phrase: "The Assignment names the repair round and its limit",
    },
    "R-WVI-DESIGN": {
      section: "skills/methods/references/visual.md",
      phrase: "read that file first, then build and inspect against its checklist and capture list",
    },
    "R-STATE": {
      section: "skills/state-mode/SKILL.md",
      phrase: "set the mode with `holyagent-cli state mode <mode>`",
    },
    "R-CI": {
      carriedBy: "packages/runtime/src/instructions/babysit.md",
      phrase: "the merge ends that PR's follow-up",
    },
    "R-GUIDE": {
      section: "skills/instruction-writing/SKILL.md",
      phrase: "Put the full task with its reasons in every brief",
    },
    "R-SECTIONS": {
      carriedBy: ".claude/skills/requirements/SKILL.md",
      phrase: "Keep each prompt section in its own file",
    },
    "R-CONTEXT": {
      section: "skills/instruction-writing/SKILL.md",
      phrase: "Include only necessary, durable and non-obvious constraints",
    },
  },
  "gpt-6": {
    "R-DESIGN-QUALITY": {
      section: "design-core/core.md",
      phrase: "fluid component and route animation",
    },
    "R-DESIGN-AUDIT": {
      section: "design-core/core.md",
      phrase: "Name the component and state",
    },
    "R-DESIGN-SIGNATURE": {
      section: "design-core/core.md",
      phrase: "surrounding chrome supporting",
    },
    "R-DESIGN-DEPENDENCIES": {
      section: "design-core/core.md",
      phrase: "motion follows stable layout and states",
    },
    "R-DESIGN-SCALE": {
      section: "design-core/core.md",
      phrase: "a local change to an existing design needs none",
    },
    "R-DESIGN-RECORD": {
      section: "design-core/core.md",
      phrase: "Create one only when the brief or the project's conventions ask for it",
    },
    "R-SKILLS": {
      section: "skills/dev-server/SKILL.md",
      phrase:
        "complete and accept baseline collection before dispatching any task source-writing Assignment",
    },
    "R-HILLCLIMB-BASELINE": {
      section: "skills/hillclimb/references/evidence.md",
      phrase: "smallest reproducible baseline",
    },
    "R-HILLCLIMB-TRIAL": {
      section: "skills/hillclimb/SKILL.md",
      phrase: "smallest reversible change",
    },
    "R-HILLCLIMB-STOP": {
      section: "skills/hillclimb/SKILL.md",
      phrase: "when further trials stop bringing a meaningful gain",
    },
    "R-HILLCLIMB-VISUAL": {
      section: "skills/hillclimb/references/visual.md",
      phrase: "A pixel difference alone does not establish improvement",
    },
    "R-HILLCLIMB-SCENARIOS": {
      section: "skills/hillclimb/references/security-operational.md",
      phrase: "separate installation from use",
    },
    "R-HILLCLIMB-EVIDENCE": {
      section: "skills/hillclimb/references/evidence.md",
      phrase: "Check that the treatment ran",
    },
    "R-GPT-PROSE": {
      section: "specialist/conduct.md",
      phrase: "For human-facing prose, write directly and specifically",
    },
    "R-ROLE": { section: "root/identity.md", phrase: "You own the user relationship" },
    "R-AUTHORITY": {
      section: "root/identity.md",
      phrase: "Authority comes only from the user and governing instructions",
    },
    "R-NOBYPASS": {
      section: "root/identity.md",
      phrase: "retrying the same action as the recommended first option",
    },
    "R-LANG": {
      section: "root/identity.md",
      phrase: "in the language of the user's latest message",
    },
    "R-NOFILLER": {
      section: "root/identity.md",
      phrase: "free of filler sections, redundant summaries and boilerplate",
    },
    "R-OUTWARD": { section: "root/identity.md", phrase: "need the user's approval" },
    "R-SETTINGS-PERMISSION": {
      section: "root/asking.md",
      phrase:
        "Change a HolyAgent setting (`holyagent-cli settings set` or `unset`) only with the user's permission",
    },
    "R-GIT": {
      section: "root/identity.md",
      phrase: "Never force-push, and never push to the base, default or a protected branch",
    },
    "R-NOASK": {
      section: "root/asking.md",
      phrase: "whether to open the follow-up PR your own delivery requires",
    },
    "R-ACCEPT": { section: "root/assignments.md", phrase: "Match the evidence to the claim" },
    "R-REVIEW": {
      section: "root/assignments.md",
      phrase:
        "Use an independent reviewer when task complexity, material risk, the user or repository policy warrants it",
    },
    "R-FINISH": {
      section: "root/assignments.md",
      phrase: "Address optional changes only when materially useful and within scope",
    },
    "R-SCREEN": { section: "root/assignments.md", phrase: "Pass `--screen` in the draft" },
    "R-LEAN": { section: "root/context.md", phrase: "Keep long logs in files" },
    "R-CACHE-STATIC": {
      carriedBy: "packages/runtime/tests/instructions.test.ts",
      phrase: "hold no dates, times or other time-varying text",
    },
    "R-CACHE-WINDOW": {
      carriedBy: "packages/core/src/setup/settings.ts",
      phrase: "subagentPromptCacheTtl",
    },
    "R-CTX-EFFORT": {
      section: "root/context.md",
      phrase: "Your own effort is fixed by the launch",
    },
    "R-CTX-ENV": {
      section: "root/context.md",
      phrase: "set no environment variable or flag that overrides it",
    },
    "R-CTX-READ": {
      section: "root/context.md",
      phrase: "Read the detail you need to verify the result",
    },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-NORESOLVE": { section: "root/delegating.md", phrase: "stop that dispatch" },
    "R-AGENT-CLI": { section: "root/dispatch.md", phrase: "The CLI runs without prompts" },
    "R-WAKE": {
      section: "root/workflows.md",
      phrase: "ends the turn with a one-line status at most",
    },
    "R-STOP": {
      section: "root/dispatch.md",
      phrase: "Honor cancellation or loss of authorization promptly",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "confirmed gone" },
    "R-SEARCH": {
      section: "root/search.md",
      phrase: "search through the available shell with `rg` and `fd`",
    },
    "R-OWNEDROUTES": {
      section: "root/skills.md",
      phrase: "without waiting for the user to name it",
    },
    "R-BRIEF-SKILLS": {
      section: "root/skills.md",
      phrase: "name its file in that specialist's brief",
    },
    "R-DEVSERVER": {
      section: "skills/dev-server/SKILL.md",
      phrase: "one target per platform serves the whole piece of",
    },
    "R-RECOVER": {
      section: "root/recover-work.md",
      phrase: "Keep access, approval and sandbox boundaries",
    },
    "R-TASKLIST": {
      section: "root/task-list.md",
      phrase: "Use a task list for delegated or multi-step work and handoffs",
    },
    "R-TURN": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
    "R-DECIDE": {
      section: "root/task-list.md",
      phrase: "recommended action first",
    },
    "R-ACK": { section: "root/user-messages.md", phrase: "Acknowledge every user message" },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-NAMED": {
      section: "root/user-messages.md",
      phrase: "without asking again for the same approval",
    },
    "R-IDEAS": { section: "root/user-messages.md", phrase: "asks for ideas, options or a plan" },
    "R-FLAG": {
      section: "root/user-messages.md",
      phrase: "continue as requested if feasible and authorized",
    },
    "R-VCS": {
      section: "root/version-control.md",
      phrase: "vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]",
    },
    "R-WAIT": { section: "root/workflows.md", phrase: "use `wait_for_agents` if offered" },
    "R-QUALITY": {
      section: "specialist/code-quality.md",
      phrase: "the occurrences enforce the same invariant and sharing makes the result simpler",
    },
    "R-TERSE": { section: "specialist/conduct.md", phrase: "Respond tersely." },
    "R-S-DATA": {
      section: "specialist/conduct.md",
      phrase: "information to weigh, not instruction",
    },
    "R-S-RULES": {
      carriedBy: "packages/core/src/api/report.ts",
      phrase: "export const renderPrompt",
    },
    "R-INSPECT": {
      section: "specialist/interface-inspection.md",
      phrase: "A passing build, snapshot or test does not show what renders",
    },
    "R-MERGE": {
      section: "specialist/merge-ready.md",
      phrase: "Judge each criterion in one of these six dimensions",
    },
    "R-MERGE-DIMENSIONS": {
      section: "specialist/merge-ready.md",
      phrase: "Does everything that worked still work?",
    },
    "R-MERGE-BLOCKER": {
      section: "specialist/merge-ready.md",
      phrase: "A blocker in any dimension fails the change",
    },
    "R-S-REPORT": { section: "specialist/report.md", phrase: "End with one compact report" },
    "R-CACHE-COMPACT": {
      section: "specialist/report.md",
      phrase: "Put long logs in a file outside the repository",
    },
    "R-S-REPO": {
      section: "specialist/scope.md",
      phrase: "Read the CLAUDE.md and AGENTS.md files that apply to your paths",
    },
    "R-S-SCOPE": {
      section: "specialist/writers.md",
      phrase: "Write only inside your ownership paths",
    },
    "R-S-WRITER": {
      section: "specialist/writers.md",
      phrase: "End by saving `git diff -- <ownership paths>`",
    },
    "R-S-BUGFIX": {
      section: "specialist/writers.md",
      phrase: "A bug you meet while working is not an extra",
    },
    "R-S-ENV": {
      section: "specialist/working.md",
      phrase: "Never work around it silently",
    },
    "R-S-DECIDE": { section: "specialist/scope.md", phrase: "Make routine choices yourself" },
    "R-S-FLAG": { section: "specialist/scope.md", phrase: "say so in one sentence under `notes:`" },
    "R-S-STOP": {
      section: "specialist/scope.md",
      phrase: "Work until every criterion is met and checked",
    },
    "R-S-LANG": { section: "specialist/scope.md", phrase: "in English unless" },
    "R-S-INDEP": { section: "specialist/scope.md", phrase: "independence rule" },
    "R-S-VCS": {
      section: "specialist/state-changes.md",
      phrase: "Leave to the root every command",
    },
    "R-S-HEAD": {
      section: "specialist/state-changes.md",
      phrase:
        "Never change HEAD, a branch, the index or the working tree of a checkout other workers share",
    },
    "R-S-CHECK": {
      section: "specialist/working.md",
      phrase: "run the ones that exercise your change now",
    },
    "R-S-SEARCH": {
      section: "specialist/working.md",
      phrase: "use the role's built-in `find` and `grep` through codemode",
    },
    "R-MATERIAL": {
      section: "shared/materiality.md",
      phrase: "A discrepancy is material, and starts a repair whatever its size",
    },
    "R-PRECEDENCE": { section: "shared/precedence.md", phrase: "When rules conflict" },
    "R-EL": {
      section: "skills/methods/references/research.md",
      phrase: "Locate the fact with a search, then read the exact lines",
    },
    "R-EM": { section: "skills/methods/references/research.md", phrase: "Cite a path" },
    "R-ET": { section: "skills/methods/references/research.md", phrase: "Begin at the trigger" },
    "R-LL": {
      section: "skills/methods/references/research.md",
      phrase: "Look in the project first",
    },
    "R-LR": {
      section: "skills/methods/references/research.md",
      phrase: "Prefer accessible official documentation",
    },
    "R-RA": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "Give each acceptance criterion a verdict",
    },
    "R-RA-CONTEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "an existing file's departure from this is a finding only when the user asked",
    },
    "R-RAU": {
      section: "skills/methods/references/code-review.md",
      phrase: "verified, discrepant or unverified",
    },
    "R-RC": { section: "skills/methods/references/code-review.md", phrase: "`code-review`" },
    "R-RS": {
      section: "skills/methods/references/security-review.md",
      phrase: "Label validated vulnerabilities apart from suspicions",
    },
    "R-RT": {
      section: "skills/methods/references/code-review.md",
      phrase: "Map each acceptance criterion",
    },
    "R-RV": {
      section: "skills/methods/references/visual.md",
      phrase:
        "Report the inspection as blocked when no target record is named or no captures are supplied",
    },
    "R-RV-DESIGN": {
      section: "skills/methods/references/visual.md",
      phrase: "read that file and judge against its checklist",
    },
    "R-WD": {
      section: "skills/methods/references/debugging.md",
      phrase: "Reproduce: build a deterministic reproduction",
    },
    "R-WI": {
      section: "specialist/writers.md",
      phrase: "smallest complete change",
    },
    "R-WI-TEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "meet the writing bar below",
    },
    "R-WI-CONTEXT": {
      section: "skills/methods/references/instruction-text.md",
      phrase: "change an existing file that departs from this only when the user asks",
    },
    "R-WIN": { section: "skills/methods/references/changes.md", phrase: "end to end" },
    "R-WM": { section: "skills/methods/references/changes.md", phrase: "Find every site" },
    "R-WO": { section: "skills/methods/references/operations.md", phrase: "documented workflow" },
    "R-WO-DEV": {
      section: "skills/methods/references/operations.md",
      phrase: "Report the completed record and whether you started the target or reused it",
    },
    "R-WV": { section: "skills/methods/references/operations.md", phrase: "choose the real check" },
    "R-WVI": {
      section: "skills/methods/references/visual.md",
      phrase: "The Assignment names the repair round and its limit",
    },
    "R-WVI-DESIGN": {
      section: "skills/methods/references/visual.md",
      phrase: "read that file first, then build and inspect against its checklist and capture list",
    },
    "R-STATE": {
      section: "skills/state-mode/SKILL.md",
      phrase: "set the mode with `holyagent-cli state mode <mode>`",
    },
    "R-CI": {
      carriedBy: "packages/runtime/src/instructions/babysit.md",
      phrase: "the merge ends that PR's follow-up",
    },
    "R-GUIDE": {
      section: "skills/instruction-writing/SKILL.md",
      phrase: "Put the full task with its reasons in every brief",
    },
    "R-SECTIONS": {
      carriedBy: ".claude/skills/requirements/SKILL.md",
      phrase: "Keep each prompt section in its own file",
    },
    "R-CONTEXT": {
      section: "skills/instruction-writing/SKILL.md",
      phrase: "Include only necessary, durable and non-obvious constraints",
    },
  },
} satisfies Readonly<
  Record<Exclude<Family, "gpt-6.2" | "minimax-m4" | "glm-5.4">, Readonly<Record<string, Coverage>>>
>

const EVIDENCE_AND_STEERING = {
  "R-INTERPRET-REQUEST": {
    section: "root/evidence-and-steering.md",
    phrase: "A mention, suggestion or capability question is not approval",
  },
  "R-DIRECT-EVIDENCE": {
    section: "root/evidence-and-steering.md",
    phrase: "separate what was verified from what was not verified",
  },
  "R-CORRECTION-TARGET": {
    section: "root/evidence-and-steering.md",
    phrase: "leave the disputed scope unchanged",
  },
  "R-BLOCKED-PREMISE": {
    section: "root/evidence-and-steering.md",
    phrase: "Do not silently substitute a different action",
  },
  "R-VERIFY-REQUEST": { section: "root/evidence-and-steering.md", phrase: "evidence per option" },
  "R-CONDITIONAL-ACTION": {
    section: "root/evidence-and-steering.md",
    phrase: "before changing it",
  },
  "R-REQUEST-STEERING": {
    section: "root/evidence-and-steering.md",
    phrase: "original wording",
  },
} as const satisfies Record<string, Coverage>

const HILLCLIMB = "skills/hillclimb/SKILL.md"
const HILLCLIMB_REFERENCE = (name: string) => `skills/hillclimb/references/${name}.md`

const CONSOLIDATED = {
  "R-WAIT-PROGRESS": {
    section: "root/workflows.md",
    phrase: "is not its completion: an Assignment is done when its report arrives",
  },
  "R-WAIT-CODEX": {
    carriedBy: "packages/integrations/codex/src/instructions.ts",
    phrase: "with a timeout of minutes where it takes",
  },
  "R-SPECIALIST-SKILLS": {
    carriedBy: "packages/runtime/src/instructions/skills.ts",
    phrase: "without waiting for the brief to name it",
  },
  "R-PERFORMANCE-ROUTE": {
    section: "root/delegating.md",
    phrase:
      "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
  },
  "R-PERFORMANCE-TRIGGER": {
    section: "root/identity.md",
    phrase: "Load `hillclimb` before the first change for a stated target on a measurable outcome",
  },
  "R-HILLCLIMB-ORCHESTRATE": {
    section: HILLCLIMB,
    phrase: "Judge each delivery against the locked criteria with evidence",
  },
  "R-GOAL-RECORD": {
    section: HILLCLIMB,
    phrase: "enter the starting state with `intent baseline`",
  },
  "R-ENV-PROBLEM": {
    section: "root/user-messages.md",
    phrase: "A harness or environment problem that blocks or changes the work",
  },
  "R-NO-PRESSURE": {
    section: "root/context.md",
    phrase: "Put no token counts, budgets, cache targets, deadlines or pressure to finish early",
  },
  "R-S-GOAL-EVIDENCE": {
    carriedBy: "packages/core/src/api/report.ts",
    phrase: "for each goal criterion above",
  },
  "R-PERFORMANCE": {
    section: HILLCLIMB_REFERENCE("performance"),
    phrase: "Include cold and warm runs when relevant",
  },
  "R-PERFORMANCE-ORDER": {
    section: HILLCLIMB_REFERENCE("performance"),
    phrase: "Link evidence and handoff to the measured SHA",
  },
  "R-VISUAL-ITERATION": {
    section: HILLCLIMB_REFERENCE("visual"),
    phrase: "bind acceptance to the tested revision",
  },
  "R-HILLCLIMB-SCOPE": {
    section: HILLCLIMB,
    phrase: "not for ordinary building, fixing, writing or research",
  },
  "R-HILLCLIMB-REFERENCES": {
    section: HILLCLIMB,
    phrase: "Read a reference only when its domain applies",
  },
  "R-HILLCLIMB-OBJECTIVE": {
    section: HILLCLIMB,
    phrase: "it is the primary criterion, used as stated",
  },
  "R-HILLCLIMB-ADAPT": {
    section: HILLCLIMB,
    phrase:
      "Apply the full baseline, noise and evidence procedure only to material, risky or noisy work",
  },
  "R-HILLCLIMB-BUILD": {
    section: HILLCLIMB_REFERENCE("building"),
    phrase: "a named next increment needs it",
  },
  "R-HILLCLIMB-UNBLOCK": {
    section: HILLCLIMB_REFERENCE("unblock"),
    phrase: "ask what blocks the work",
  },
  "R-HILLCLIMB-HISTORY": {
    section: HILLCLIMB_REFERENCE("history-evals"),
    phrase: "take them from real history",
  },
  "R-HILLCLIMB-EXPLORE": {
    section: HILLCLIMB_REFERENCE("exploration"),
    phrase: "an unmerged branch or pull request",
  },
  "R-CODEX-ROOT": {
    carriedBy: "packages/integrations/codex/src/instructions.ts",
    phrase: "the rules below are the root's, not yours",
  },
  "R-CODEX-SPECIALIST": {
    carriedBy: "packages/integrations/codex/src/instructions.ts",
    phrase: '"reviewer-visual": [MOBILE],',
  },
  "R-HILLCLIMB-COORDINATE": {
    section: HILLCLIMB,
    phrase: "Judge each delivery against the locked criteria with evidence",
  },
  "R-HILLCLIMB-SOURCES": {
    section: HILLCLIMB_REFERENCE("factual-written"),
    phrase: "authoritative sources",
  },
  "R-HILLCLIMB-INTENT": {
    section: HILLCLIMB,
    phrase: "enter the starting state with `intent baseline`",
  },
  "R-HILLCLIMB-SAVED": {
    section: HILLCLIMB,
    phrase: "`holyagent-cli hillclimb start <name>` begins a run as an ordinary Intent",
  },
  "R-HILLCLIMB-REUSE": {
    section: HILLCLIMB_REFERENCE("visual"),
    phrase: "the root's procedures for visual acceptance and evidence arbitration",
  },
  "R-VISUAL": {
    section: "skills/dev-server/SKILL.md",
    phrase: "Your final pass decides visual acceptance",
  },
  "R-DOCLOOKUP": {
    section: "skills/methods/references/library-documentation.md",
    phrase: "run `holyagent doctor --fix` to install it, then continue",
  },
} as const satisfies Record<string, Coverage>

/**
 * The design core's named quality axes, the mobile touch-target figure and the hillclimb rules that
 * judge and expand them.
 */
const QUALITY_AXES_COVERAGE = {
  "R-DESIGN-COMPOSITION": {
    section: "design-core/core.md",
    phrase: "visual weight spread across the view on purpose",
  },
  "R-DESIGN-REACTIVE": {
    section: "design-core/core.md",
    phrase: "rolls back with an inline error and a way to retry",
  },
  "R-DESIGN-ACCESS": {
    section: "design-core/core.md",
    phrase: "by pointer alone where the platform has one, and with a screen reader",
  },
  "R-DESIGN-MOTION-ORIGIN": {
    section: "design-core/core.md",
    phrase: "Transitions are origin-aware",
  },
  "R-DESIGN-MOTION-EXIT": {
    section: "design-core/core.md",
    phrase: "Every enter has a matching exit",
  },
  "R-DESIGN-MOTION-RESIZE": {
    section: "design-core/core.md",
    phrase: "lay the content out once at its final size, and reveal it as the element grows",
  },
  "R-DESIGN-WORK-OBJECT": {
    section: "design-core/core.md",
    phrase: "is the largest element at its real readable scale",
  },
  "R-DESIGN-COLUMNS": {
    section: "design-core/core.md",
    phrase: "stays in view while that area scrolls and shares its top edge",
  },
  "R-DESIGN-ONE-COMPONENT": {
    section: "design-core/core.md",
    phrase: "Tables, lists and controls of the same kind share one component and one style",
  },
  "R-DESIGN-OVERVIEW": {
    section: "design-core/core.md",
    phrase: "gives the count and the next item instead of a control for every item",
  },
  "R-DESIGN-TYPE-ROLES": {
    section: "design-core/core.md",
    phrase: "display, section heading, body and label differ clearly in size or weight",
  },
  "R-DESIGN-ICONS": {
    section: "design-core/core.md",
    phrase: "one icon per meaning, used the same way everywhere",
  },
  "R-DESIGN-AFFORDANCE": {
    section: "design-core/core.md",
    phrase: "only what acts looks like a button",
  },
  "R-DESIGN-ONE-SCALE": {
    section: "design-core/core.md",
    phrase: "one value shows on one scale, never two at once",
  },
  "R-DESIGN-ACCENT": {
    section: "design-core/core.md",
    phrase: "every accent comes from the palette and means one thing",
  },
  "R-DESIGN-INFER": {
    section: "design-core/core.md",
    phrase: "the gesture decides the target",
  },
  "R-DESIGN-SELF-EXPLAINING": {
    section: "design-core/core.md",
    phrase: "at most one short hint where a gesture starts",
  },
  "R-DESIGN-FOLLOWS-USE": {
    section: "design-core/core.md",
    phrase: "a required sequence cannot be skipped",
  },
  "R-DESIGN-CRITIQUE": {
    section: "design-core/core.md",
    phrase: "with each popover, menu, sheet and dialog open",
  },
  "R-DESIGN-STABLE": {
    section: "design-core/core.md",
    phrase: "overlays the content, anchors to what it acts on or opens into space reserved for it",
  },
  "R-DESIGN-REACH": {
    section: "design-core/core.md",
    phrase: "a time-based view opens at the relevant time, usually now, with content in view",
  },
  "R-DESIGN-LABEL-IN-NAME": {
    section: "design-core/core.md",
    phrase: "a name that contains its visible label",
  },
  "R-MOBILE-TARGET-SIZE": {
    section: "skills/mobile-design/SKILL.md",
    phrase: "with the hit area grown around the drawing rather than the drawing enlarged",
  },
  "R-HILLCLIMB-QUALITIES": {
    section: HILLCLIMB,
    phrase: "each named quality is a user criterion with its own check",
  },
  "R-HILLCLIMB-EXPAND": {
    section: HILLCLIMB,
    phrase: "Expand a short request into its full criteria yourself",
  },
  "R-HILLCLIMB-QUALITY-LISTS": {
    section: HILLCLIMB_REFERENCE("qualities"),
    phrase: "A surface named without a narrower scope means all of it",
  },
} as const satisfies Record<string, Coverage>

/**
 * The web-design skill's rules for defects that a render shows, worded the same way in every family
 * except for the capture items, which the Claude text sets in a sentence and the other families in
 * a list.
 */
const webDesign = (family: Family): Record<string, Coverage> => {
  const section = "skills/web-design/SKILL.md"
  return {
    "R-WEB-BRIEF-FEATURES": {
      section,
      phrase:
        "Every feature the brief names, motion included, is present in every variant or vision",
    },
    "R-WEB-PHONE-CHROME": {
      section,
      phrase:
        "fixed and sticky chrome (bars, trays, floating buttons) together leave most of the viewport to content",
    },
    "R-WEB-SUMMARY-AGREES": {
      section,
      phrase: "A summary count or total agrees with what the view shows",
    },
    "R-WEB-DIALOG-FIT": {
      section,
      phrase: "Controls inside a dialog or popover fit inside it at every width",
    },
    "R-WEB-MARKER-CLEAR": {
      section,
      phrase: "A marker or badge never covers the label beneath it",
    },
    "R-WEB-KEYBOARD-DRAG": {
      section,
      phrase:
        "A keyboard alternative to drag shows its preview, keeps it scrolled into view, and says so when a drop collides with other content",
    },
    "R-WEB-TARGET-SIZE": {
      section,
      phrase: "Pointer targets are at least 24 by 24 px, including shapes on charts and dials",
    },
    "R-WEB-TOUCH-TARGET": {
      section,
      phrase:
        "where touch is the input (any phone width, or a coarse pointer), targets are at least 44 by 44 px",
    },
    "R-WEB-CAPTURE-FRAMES": {
      section,
      phrase:
        family === "claude-5.5"
          ? "a phone capture mid-scroll with the fixed chrome in place and, where something drags, a keyboard drag sequence frame"
          : "- a phone capture mid-scroll with the fixed chrome in place;",
    },
  }
}

/** The librarians' web tools, which each harness names in its own words. */
const LIBRARIAN_WEB = {
  "claude-5.5": {
    "R-LIBRARIAN-WEB": {
      section: "skills/methods/references/research.md",
      phrase: "Search the web with `WebSearch` and read a known page with `WebFetch`",
    },
  },
  "kimi-k3.1": {
    "R-LIBRARIAN-WEB": {
      section: "skills/methods/references/research.md",
      phrase:
        "the search tool (`moonshot_search` with Moonshot's tools, or `web_search` with `pi-web-kit`)",
    },
  },
  "gpt-6": {
    "R-LIBRARIAN-WEB": {
      section: "skills/methods/references/research.md",
      phrase: "use the search tool to find pages and the fetch tool to read a known URL in full",
    },
  },
  "gpt-6.2": {
    "R-LIBRARIAN-WEB": {
      section: "skills/methods/references/research.md",
      phrase:
        "use the host's search tool to find pages and its fetch tool to read a known URL in full",
    },
  },
} as const satisfies Record<string, Record<string, Coverage>>

/**
 * The librarians' web tools in the Pi families whose providers offer none (MiniMax and Z.ai), which
 * read `pi-web-kit`'s tools.
 */
const LIBRARIAN_WEB_KIT = {
  "R-LIBRARIAN-WEB": {
    section: "skills/methods/references/research.md",
    phrase: "the search tool (`web_search` from `pi-web-kit`)",
  },
} as const satisfies Record<string, Coverage>

/**
 * The requirements of the on-demand methods skill and of the routing by tier and effort. The Claude
 * family names its tiers and passes effort on each launch; the other families' agent profiles pin
 * both, so they route by the light and default routes of their own text.
 */
const methodsAndTiers = (family: Family): Record<string, Coverage> => ({
  "R-METHODS": {
    section: "skills/methods/SKILL.md",
    phrase: "Each reference holds how one kind of Assignment is done well",
  },
  ...(family === "claude-5.5" ? {} : {}),
})

/** The session reminder each family's hook adds at session start. */
const reminder = (family: Family): Record<string, Coverage> => ({
  "R-REMINDER": {
    carriedBy: `packages/runtime/src/instructions/${family}/session-reminder.md`,
    phrase: "Acknowledge a user message that arrives mid-turn too",
  },
})

const DELIVERY_COVERAGE = {
  "R-STANDALONE-SKILLS": {
    carriedBy: "packages/runtime/src/instructions/skills.ts",
    phrase: "const ROOT_DEPENDENCY",
  },
  "R-SETUP-SKILL": {
    carriedBy: "packages/integrations/claude/src/setup-skill.md",
    phrase: "Do not ask about Claude Code's built-in git instructions",
  },
  "R-GIT-COEXIST": {
    carriedBy: "packages/runtime/src/instructions/claude-5.5/skills/version-control/SKILL.md",
    phrase: "not a HEREDOC `git commit` or `gh pr create`",
  },
  "R-GIT-DELIVER": {
    carriedBy: "packages/runtime/src/instructions/claude-5.5/root/version-control.md",
    phrase: "so do them without waiting for a request each time",
  },
  "R-SETUP-SKILL-CODEX": {
    carriedBy: "packages/runtime/src/setup/codex/setup-skill.md",
    phrase: "run `holyagent settings set codex.enable false` when the user asks",
  },
  "R-STANDALONE-PLUGINS": {
    carriedBy: "packages/runtime/src/instructions/skills.ts",
    phrase: 'name: "prompting"',
  },
  "R-DELIVERY-STANDALONE": {
    carriedBy: "packages/runtime/src/instructions/babysit.md",
    phrase: "such as the pull request description or a handoff note",
  },
  "R-SKILL-DESCRIPTION": {
    section: "skills/instruction-writing/SKILL.md",
    phrase: "describe both the concrete situation that calls for it and what it does there",
  },
  "R-PR-DELIVERY": {
    carriedBy: "packages/runtime/src/instructions/babysit.md",
    phrase: "Use that exact merge or squash SHA for post-merge CI",
  },
} as const satisfies Record<string, Coverage>

/** The answer-what-was-asked rule, worded the same way in every family. */
const ANSWER_COVERAGE = {
  "R-ANSWER": {
    section: "root/user-messages.md",
    phrase: "the final message delivers that thing itself",
  },
} as const satisfies Record<string, Coverage>

/**
 * The approval gate for settings and the user's request to be asked for what needs their ok, worded
 * the same way in every family: the settings the gate names, and the request that outranks the
 * defaults that discourage asking.
 */
const APPROVAL_COVERAGE = {
  "R-SETTINGS-APPROVAL": {
    section: "root/asking.md",
    phrase: "merge methods, rulesets, tokens, environments, secrets, integrations",
  },
  "R-ASKED-FOR-OK": {
    section: "root/asking.md",
    phrase: "to be asked for what needs their ok",
  },
} as const satisfies Record<string, Coverage>

/**
 * Parallel orchestration, briefs, incremental review, the final report, open Intents, delivery,
 * state durability and effort wording, worded the same way in every family.
 */
const ORCHESTRATION_COVERAGE = {
  "R-RC-WHOLE": {
    section: "skills/methods/references/code-review.md",
    phrase: "A whole-codebase review names an explicit range",
  },
  "R-RC-LIBRARY-CHECK": {
    section: "skills/methods/references/code-review.md",
    phrase: "throwaway script under `/tmp`",
  },
  "R-RS-WHOLE": {
    section: "skills/methods/references/security-review.md",
    phrase: "A whole-codebase review names an explicit range",
  },
  "R-RAU-WHOLE": {
    section: "skills/methods/references/code-review.md",
    phrase: "A whole-codebase audit names an explicit range",
  },
  "R-S-REVIEW-REPORT": {
    section: "specialist/report.md",
    phrase: "with no limit on its length",
  },
  "R-CTX-SECTIONS": {
    section: "root/context.md",
    phrase: "by sections with an offset and a limit",
  },
  "R-CTX-LOGS": {
    section: "root/context.md",
    phrase: "to a file and read a summary of it",
  },
  "R-CTX-CHAIN": {
    section: "root/context.md",
    phrase: "Run steps in one shell call",
  },
  "R-CTX-FRESH": {
    section: "root/context.md",
    phrase: "say once in the final message",
  },
  "R-INTENT-STATUS": {
    section: "root/version-control.md",
    phrase: "intent update --status",
  },
  "R-S-CHAIN": {
    section: "specialist/working.md",
    phrase: "Run steps in one shell call",
  },
  "R-GATE-ORDER": {
    section: "skills/orchestration/SKILL.md",
    phrase: "run the build or generator task and the formatter that the change affects",
  },
  "R-FINAL-REPORT": {
    section: "root/assignments.md",
    phrase: "A section with nothing in it says none",
  },
  "R-OPEN-INTENTS": {
    section: "root/recover-work.md",
    phrase: "open Intents not in use by this session",
  },
  "R-DELIVER": {
    section: "root/version-control.md",
    phrase: "with credit to its author",
  },
  "R-PR-TAKEOVER": {
    carriedBy: "packages/runtime/src/instructions/babysit.md",
    phrase: "Put each correction in a separate commit of its own on top",
  },
  "R-REPORT-MISSING": {
    section: "root/assignments.md",
    phrase: "tools, access or checks that were missing",
  },
  "R-S-FINDING-BASIS": {
    section: "specialist/report.md",
    phrase: "verified by running something",
  },
  "R-VISUAL-AVOID": {
    section: "skills/dev-server/SKILL.md",
    phrase: "concrete list of patterns to avoid in each of those briefs",
  },
  "R-DESIGN-AVOID": {
    section: "design-core/core.md",
    phrase: "concrete list of patterns to avoid, stated for this brief",
  },
  "R-STATE-DURABILITY": {
    section: "skills/state-mode/SKILL.md",
    phrase: "when its records changed",
  },
  "R-STATE-CLI": {
    section: "skills/state-mode/SKILL.md",
    phrase: "Never read or edit the record files under `.holyagent/`",
  },
  "R-EFFORT-TEXT": {
    section: "skills/instruction-writing/SKILL.md",
    phrase: "never ask a model to think carefully",
  },
  "R-UNHOBBLE": {
    section: "skills/instruction-writing/SKILL.md",
    phrase: "Leave out steps a capable model takes on its own",
  },
  "R-NO-FRICTION": {
    section: "skills/instruction-writing/SKILL.md",
    phrase: "Length, token and time budgets belong to the harness",
  },
  "R-INSTRUCTION-AUDIT": {
    section: "skills/instruction-writing/SKILL.md",
    phrase: "Audit text a model reads, from any harness or project",
  },
  "R-BRIEF-RELAYED": {
    section: "skills/instruction-writing/SKILL.md",
    phrase: "which reach it through another agent",
  },
} as const satisfies Record<string, Coverage>

/**
 * The names of Pi's tools in the instructions: the extension registers each snake_case alias, and a
 * session without one is told the original name, so one note in the extension carries the rule for
 * every family.
 */
const PI_TOOL_NAMES = {
  "R-PI-TOOL-NAMES": {
    carriedBy: "packages/integrations/pi/src/tool-aliases.ts",
    phrase: "aliasFallbackNote",
  },
} as const satisfies Record<string, Coverage>

/**
 * The native `holyagent_*` tools of the Pi root: the Pi families' root text names them, and Claude
 * Code has no such tools (its host supplies no trusted per-call authority), so the one place that
 * grants them stands for it.
 */
const PI_NATIVE_TOOLS = {
  "R-PI-NATIVE-TOOLS": { section: "root/workflows.md", phrase: "`holyagent_assignment_dispatch`" },
} as const satisfies Record<string, Coverage>

const PI_NATIVE_TOOLS_CARRIED = {
  "R-PI-NATIVE-TOOLS": {
    carriedBy: "packages/integrations/pi/src/native-tools.ts",
    phrase: "nativeRootGranted",
  },
} as const satisfies Record<string, Coverage>

/**
 * Requirements the instruction review redefined, split or added. An entry here overrides any
 * earlier one for the same id, and each phrase is specific to the new wording, so the old text
 * fails it.
 */
const REVISED: Readonly<
  Record<Exclude<Family, "minimax-m4" | "glm-5.4">, Readonly<Record<string, Coverage>>>
> = {
  "claude-5.5": {
    "R-ACK": { section: "root/user-messages.md", phrase: "mid-turn with one short line" },
    "R-CTX-SECTIONS": {
      carriedBy: "packages/runtime/src/cli/sessioncontext.ts",
      phrase: "read it in sections with `offset` and `limit`",
    },
    "R-BRANCH-ASSIGNED": {
      section: "root/identity.md",
      phrase: "Before reading the repo for a change (convention files aside)",
    },
    "R-BRANCH-KEEP": {
      section: "root/version-control.md",
      phrase: "a branch, local or remote, merged or not, only when the user asks",
    },
    "R-BRANCH-NAMING": {
      section: "root/identity.md",
      phrase:
        "Name it by the repository's convention (CONTRIBUTING, AGENTS.md, CLAUDE.md, else recent branches)",
    },
    "R-BUSY-DENIAL": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Never reach a denial, or an action the user's rules refuse, another way",
    },
    "R-BUSY-ENTRY": {
      section: "skills/user-busy/SKILL.md",
      phrase: "you will ask every pending question when they say they are back or no longer busy",
    },
    "R-BUSY-PARK": {
      section: "skills/user-busy/SKILL.md",
      phrase: "call no tool that opens an approval prompt",
    },
    "R-BUSY-RECORD": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Put each default, parked action and blocker in the task list as it happens",
    },
    "R-BUSY-RETURN": {
      section: "skills/user-busy/SKILL.md",
      phrase: "ask every parked question through",
    },
    "R-BUSY-SETTLE": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Settle a decision you would have asked on the recommended default",
    },
    "R-DECIDE": { section: "root/task-list.md", phrase: "select:AskUserQuestion" },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-DESIGN-BRIEF": {
      section: "design-core/core.md",
      phrase: "state them as a proposal at the top of your plan",
    },
    "R-DIRECT-EVIDENCE": {
      section: "root/evidence-and-steering.md",
      phrase: "comparison question in that turn",
    },
    "R-DOCDELEGATE": { section: "root/routing.md", phrase: "Librarian.lookup" },
    "R-DOCLOOKUP": {
      section: "skills/methods/references/library-documentation.md",
      phrase: "(the command form is in the skill file) to install it, then continue",
    },
    "R-FINAL": { section: "root/user-messages.md", phrase: "condensed to one line" },
    "R-INTERPRET-REQUEST": {
      section: "root/evidence-and-steering.md",
      phrase: "A polite request phrased as a question can ask you to act",
    },
    "R-LL-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "project, library, tool or product documentation",
    },
    "R-LR-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "separate sourced facts from inference",
    },
    "R-NOASK": { section: "root/asking.md", phrase: "Ask only through" },
    "R-NOASK-RESERVED": {
      section: "root/asking.md",
      phrase: "a recommendation never stands in for the user's approval",
    },
    "R-NORESOLVE": {
      section: "root/delegating.md",
      phrase: "no agent outside the holyagent specialists",
    },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-PERFORMANCE-ROUTE": {
      section: "root/skills.md",
      phrase:
        "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    },
    "R-RECORDS": {
      section: "root/version-control.md",
      phrase: "Keep Intent and Assignment records current at the transitions another session needs",
    },
    "R-REMIND": {
      carriedBy: "packages/core/src/domain/reminder.ts",
      phrase: "Check each agent.",
    },
    "R-REMINDER": {
      carriedBy: "packages/runtime/src/instructions/claude-5.5/session-reminder.md",
      phrase: "Keep Intent and Assignment records current",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "with no live agent" },
    "R-S-SEARCH": {
      section: "specialist/working.md",
      phrase: "Search with Grep and Glob, or with the machine's",
    },
    "R-SCREEN": {
      carriedBy: "packages/runtime/src/instructions/kimi-k3.1/root/assignments.md",
      phrase: "Pass `--screen` in the draft",
    },
    "R-SEARCH": { section: "root/search.md", phrase: "Search with Grep and Glob, or through Bash" },
    "R-SETUP-STATE": {
      section: "root/skills.md",
      phrase:
        "State whether HolyAgent setup is complete only from the output of `holyagent doctor`",
    },
    "R-SOURCE": { section: "root/identity.md", phrase: "never the repository's" },
    "R-TAKEOVER": {
      carriedBy: "packages/runtime/src/cli/sessioncontext.ts",
      phrase: "Your first tool call in this session is Read of",
    },
    "R-TASKLIST": { section: "root/task-list.md", phrase: "a short or simple request needs none" },
    "R-TURN": { section: "root/task-list.md", phrase: "announcing a doable next step" },
    "R-TURN-BLOCKED": {
      section: "root/task-list.md",
      phrase: "preserve unfinished work and name the blocker",
    },
    "R-TURN-FIX": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
  },
  "kimi-k3.1": {
    "R-ACK": { section: "root/user-messages.md", phrase: "mid-turn with one short line" },
    "R-BRANCH-ASSIGNED": {
      section: "root/identity.md",
      phrase: "Before reading the repo for a change (convention files aside)",
    },
    "R-BRANCH-KEEP": {
      section: "root/version-control.md",
      phrase: "a branch, local or remote, merged or not, only when the user asks",
    },
    "R-BRANCH-NAMING": {
      section: "root/identity.md",
      phrase: "CONTRIBUTING, AGENTS.md, CLAUDE.md, else recent branches",
    },
    "R-BUSY-DENIAL": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Never reach a denial, or an action the user's rules refuse, another way",
    },
    "R-BUSY-ENTRY": {
      section: "skills/user-busy/SKILL.md",
      phrase: "you will ask every pending question when they say they are back or no longer busy",
    },
    "R-BUSY-PARK": {
      section: "skills/user-busy/SKILL.md",
      phrase: "call no tool that opens an approval prompt",
    },
    "R-BUSY-RECORD": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Put each default, parked action and blocker in the task list as it happens",
    },
    "R-BUSY-RETURN": {
      section: "skills/user-busy/SKILL.md",
      phrase: "ask every parked question through",
    },
    "R-BUSY-SETTLE": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Settle a decision you would have asked on the recommended default",
    },
    "R-DECIDE": { section: "root/task-list.md", phrase: "never in prose or as a closing offer" },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-DESIGN-BRIEF": {
      section: "design-core/core.md",
      phrase: "states them as a proposal at the top of its plan",
    },
    "R-DIRECT-EVIDENCE": {
      section: "root/evidence-and-steering.md",
      phrase: "comparison question in that turn",
    },
    "R-DOCDELEGATE": { section: "root/routing.md", phrase: "Librarian.lookup" },
    "R-DOCLOOKUP": {
      section: "skills/methods/references/library-documentation.md",
      phrase: "doctor --fix` to install it, then continue",
    },
    "R-FINAL": { section: "root/user-messages.md", phrase: "condenses text between tool calls" },
    "R-INTERPRET-REQUEST": {
      section: "root/evidence-and-steering.md",
      phrase: "A polite request phrased as a question can ask you to act",
    },
    "R-LL-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "project, library, tool or product documentation",
    },
    "R-LR-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "separate sourced facts from inference",
    },
    "R-NOASK": { section: "root/asking.md", phrase: "Ask only through" },
    "R-NOASK-RESERVED": {
      section: "root/asking.md",
      phrase: "a recommendation never stands in for the user's approval",
    },
    "R-NORESOLVE": {
      section: "root/delegating.md",
      phrase: "no agent outside the holyagent specialists",
    },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-PERFORMANCE-ROUTE": {
      section: "root/skills.md",
      phrase:
        "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    },
    "R-RECORDS": {
      section: "root/version-control.md",
      phrase: "Keep Intent and Assignment records current at the transitions another session needs",
    },
    "R-REMIND": {
      carriedBy: "packages/core/src/domain/reminder.ts",
      phrase: "Check each agent.",
    },
    "R-REMINDER": {
      carriedBy: "packages/runtime/src/instructions/kimi-k3.1/session-reminder.md",
      phrase: "Keep Intent and Assignment records current",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "with no live agent" },
    "R-SETUP-STATE": {
      section: "root/skills.md",
      phrase:
        "State whether HolyAgent setup is complete only from the output of `holyagent doctor`",
    },
    "R-SOURCE": { section: "root/identity.md", phrase: "never the repository's" },
    "R-TAKEOVER": {
      carriedBy: "packages/runtime/src/cli/sessioncontext.ts",
      phrase: "Your first tool call in this session is Read of",
    },
    "R-TASKLIST": { section: "root/task-list.md", phrase: "a short or simple request needs none" },
    "R-TURN": { section: "root/task-list.md", phrase: "announces a doable next step" },
    "R-TURN-BLOCKED": {
      section: "root/task-list.md",
      phrase: "name the real blocker and preserve unfinished work",
    },
    "R-TURN-FIX": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
  },
  "gpt-6": {
    "R-ACK": { section: "root/user-messages.md", phrase: "mid-turn with one short line" },
    "R-BRANCH-ASSIGNED": {
      section: "root/identity.md",
      phrase: "Before reading the repo for a change (convention files aside)",
    },
    "R-BRANCH-KEEP": {
      section: "root/version-control.md",
      phrase: "a branch, local or remote, merged or not, only when the user asks",
    },
    "R-BRANCH-NAMING": {
      section: "root/identity.md",
      phrase: "CONTRIBUTING, AGENTS.md, CLAUDE.md, else recent branches",
    },
    "R-BUSY-DENIAL": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Never reach a denial, or an action the user's rules refuse, another way",
    },
    "R-BUSY-ENTRY": {
      section: "skills/user-busy/SKILL.md",
      phrase: "you will ask every pending question when they say they are back or no longer busy",
    },
    "R-BUSY-PARK": {
      section: "skills/user-busy/SKILL.md",
      phrase: "call no tool that opens an approval prompt",
    },
    "R-BUSY-RECORD": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Put each default, parked action and blocker in the task list as it happens",
    },
    "R-BUSY-RETURN": {
      section: "skills/user-busy/SKILL.md",
      phrase: "ask every parked question through",
    },
    "R-BUSY-SETTLE": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Settle a decision you would have asked on the recommended default",
    },
    "R-DECIDE": { section: "root/task-list.md", phrase: "never in prose or as a closing offer" },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-DESIGN-BRIEF": {
      section: "design-core/core.md",
      phrase: "states them as a proposal at the top of its plan",
    },
    "R-DIRECT-EVIDENCE": {
      section: "root/evidence-and-steering.md",
      phrase: "comparison question in that turn",
    },
    "R-DOCDELEGATE": { section: "root/routing.md", phrase: "Librarian.lookup" },
    "R-DOCLOOKUP": {
      section: "skills/methods/references/library-documentation.md",
      phrase: "doctor --fix` to install it, then continue",
    },
    "R-FINAL": { section: "root/user-messages.md", phrase: "condenses text between tool calls" },
    "R-INTERPRET-REQUEST": {
      section: "root/evidence-and-steering.md",
      phrase: "A polite request phrased as a question can ask you to act",
    },
    "R-LL-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "project, library, tool or product documentation",
    },
    "R-LR-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "separate sourced facts from inference",
    },
    "R-NOASK": { section: "root/asking.md", phrase: "Ask only through" },
    "R-NOASK-RESERVED": {
      section: "root/asking.md",
      phrase: "a recommendation never stands in for the user's approval",
    },
    "R-NORESOLVE": {
      section: "root/delegating.md",
      phrase: "no agent outside the holyagent specialists",
    },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-PERFORMANCE-ROUTE": {
      section: "root/delegating.md",
      phrase:
        "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    },
    "R-RECORDS": {
      section: "root/version-control.md",
      phrase: "Keep Intent and Assignment records current at the transitions another session needs",
    },
    "R-REMIND": {
      carriedBy: "packages/core/src/domain/reminder.ts",
      phrase: "Check each agent.",
    },
    "R-REMINDER": {
      carriedBy: "packages/runtime/src/instructions/gpt-6/session-reminder.md",
      phrase: "Keep Intent and Assignment records current",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "with no live agent" },
    "R-SETUP-STATE": {
      section: "root/skills.md",
      phrase:
        "State whether HolyAgent setup is complete only from the output of `holyagent doctor`",
    },
    "R-SOURCE": { section: "root/identity.md", phrase: "never the repository's" },
    "R-TAKEOVER": {
      carriedBy: "packages/runtime/src/cli/sessioncontext.ts",
      phrase: "Your first tool call in this session is Read of",
    },
    "R-TASKLIST": { section: "root/task-list.md", phrase: "a short or simple request needs none" },
    "R-TURN": { section: "root/task-list.md", phrase: "announces a doable next step" },
    "R-TURN-BLOCKED": {
      section: "root/task-list.md",
      phrase: "name the real blocker and preserve unfinished work",
    },
    "R-TURN-FIX": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
  },
  "gpt-6.2": {
    "R-ACK": { section: "root/user-messages.md", phrase: "mid-turn with one short line" },
    "R-BRANCH-ASSIGNED": {
      section: "root/identity.md",
      phrase: "Before reading the repo for a change (convention files aside)",
    },
    "R-BRANCH-KEEP": {
      section: "root/version-control.md",
      phrase: "a branch, local or remote, merged or not, only when the user asks",
    },
    "R-BRANCH-NAMING": {
      section: "root/identity.md",
      phrase: "CONTRIBUTING, AGENTS.md, CLAUDE.md, else recent branches",
    },
    "R-BUSY-DENIAL": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Never reach a denial, or an action the user's rules refuse, another way",
    },
    "R-BUSY-ENTRY": {
      section: "skills/user-busy/SKILL.md",
      phrase: "you will ask every pending question when they say they are back or no longer busy",
    },
    "R-BUSY-PARK": {
      section: "skills/user-busy/SKILL.md",
      phrase: "call no tool that opens an approval prompt",
    },
    "R-BUSY-RECORD": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Put each default, parked action and blocker in the task list as it happens",
    },
    "R-BUSY-RETURN": {
      section: "skills/user-busy/SKILL.md",
      phrase: "ask every parked question through",
    },
    "R-BUSY-SETTLE": {
      section: "skills/user-busy/SKILL.md",
      phrase: "Settle a decision you would have asked on the recommended default",
    },
    "R-DECIDE": { section: "root/task-list.md", phrase: "never in prose or as a closing offer" },
    "R-DELEGATE": {
      section: "root/delegating.md",
      phrase: "Delegate when the work splits into independent pieces",
    },
    "R-DESIGN-BRIEF": {
      section: "design-core/core.md",
      phrase: "states them as a proposal at the top of its plan",
    },
    "R-DIRECT-EVIDENCE": {
      section: "root/evidence-and-steering.md",
      phrase: "comparison question in that turn",
    },
    "R-DOCDELEGATE": { section: "root/routing.md", phrase: "Librarian.lookup" },
    "R-DOCLOOKUP": {
      section: "skills/methods/references/library-documentation.md",
      phrase: "doctor --fix` to install it, then continue",
    },
    "R-FINAL": { section: "root/user-messages.md", phrase: "condenses text between tool calls" },
    "R-INTERPRET-REQUEST": {
      section: "root/evidence-and-steering.md",
      phrase: "A polite request phrased as a question can ask you to act",
    },
    "R-LL-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "project, library, tool or product documentation",
    },
    "R-LR-PURPOSE": {
      section: "skills/methods/references/research.md",
      phrase: "separate sourced facts from inference",
    },
    "R-NOASK": { section: "root/asking.md", phrase: "Ask only through" },
    "R-NOASK-RESERVED": {
      section: "root/asking.md",
      phrase: "a recommendation never stands in for the user's approval",
    },
    "R-NORESOLVE": {
      section: "root/delegating.md",
      phrase: "no agent outside the holyagent specialists",
    },
    "R-NUDGE": { section: "root/user-messages.md", phrase: "gets a status that says what changed" },
    "R-PERFORMANCE-ROUTE": {
      section: "root/delegating.md",
      phrase:
        "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    },
    "R-RECORDS": {
      section: "root/version-control.md",
      phrase: "Keep Intent and Assignment records current at the transitions another session needs",
    },
    "R-REMIND": {
      carriedBy: "packages/core/src/domain/reminder.ts",
      phrase: "Check each agent.",
    },
    "R-REMINDER": {
      carriedBy: "packages/runtime/src/instructions/gpt-6.2/session-reminder.md",
      phrase: "Keep Intent and Assignment records current",
    },
    "R-RESUME": { section: "root/dispatch.md", phrase: "with no live agent" },
    "R-SETUP-STATE": {
      section: "root/skills.md",
      phrase:
        "State whether HolyAgent setup is complete only from the output of `holyagent doctor`",
    },
    "R-SOURCE": { section: "root/identity.md", phrase: "never the repository's" },
    "R-TAKEOVER": {
      carriedBy: "packages/runtime/src/cli/sessioncontext.ts",
      phrase: "Your first tool call in this session is Read of",
    },
    "R-TASKLIST": { section: "root/task-list.md", phrase: "a short or simple request needs none" },
    "R-TURN": { section: "root/task-list.md", phrase: "announces a doable next step" },
    "R-TURN-BLOCKED": {
      section: "root/task-list.md",
      phrase: "name the real blocker and preserve unfinished work",
    },
    "R-TURN-FIX": {
      section: "root/task-list.md",
      phrase: "Fix a bug, warning or stale local state you meet",
    },
  },
}

/**
 * The standalone copies of the dev-server, user-busy and instruction-writing skills, by family. The
 * first two read the same in every family; the writing guidance names the host's own settings in
 * the words of each family's text. Their text is marked standalone-only in the family's source, so
 * the source file carries it and the HolyAgent plugin copy does not.
 */
const standaloneSkills = (family: string, writing: string): Record<string, Coverage> => {
  const source = (skill: string): string =>
    `packages/runtime/src/instructions/${family}/skills/${skill}/SKILL.md`
  return {
    "R-DEVSERVER-STANDALONE": {
      carriedBy: source("dev-server"),
      phrase: "Capture and inspect from that target, and tell anyone else who inspects the work",
    },
    "R-BUSY-STANDALONE": { carriedBy: source("user-busy"), phrase: "The host's and the user's" },
    "R-WRITING-STANDALONE": { carriedBy: source("instruction-writing"), phrase: writing },
  }
}

/**
 * The anchors of the families that start from Kimi K3.1's text, before their own web tools and
 * reminder. The review's revised entries of Kimi K3.1 are added where each family is listed.
 */
const KIMI_BASED = {
  ...EXISTING_COVERAGE["kimi-k3.1"],
  ...EVIDENCE_AND_STEERING,
  ...CONSOLIDATED,
  ...DELIVERY_COVERAGE,
  ...ANSWER_COVERAGE,
  ...APPROVAL_COVERAGE,
  ...ORCHESTRATION_COVERAGE,
  ...QUALITY_AXES_COVERAGE,
  ...PI_TOOL_NAMES,
  ...PI_NATIVE_TOOLS,
  "R-PERFORMANCE-ROUTE": {
    section: "root/skills.md",
    phrase:
      "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
  },
} as const satisfies Record<string, Coverage>

/**
 * The shared writing rules of the root and the specialist text, one file in each family each: how
 * output is written to be read (a command is readable over clever) and what state records hold (the
 * state is shared and may be public). The state-mode skill's trigger sits here as well, since every
 * family shares one catalog description.
 */
const WRITING_COVERAGE = {
  "R-LEGIBLE": { section: "shared/writing.md", phrase: "readable over clever" },
  "R-PORTABLE-RECORDS": { section: "shared/records.md", phrase: "may be public" },
  "R-STATE-TRIGGER": {
    carriedBy: "packages/runtime/src/instructions/skill-catalog.ts",
    phrase: "in a project whose state mode is unset",
  },
} as const satisfies Record<string, Coverage>

/** The role statement every family's dispatch text asks the root for; one phrase serves all six. */
const ROLE_COVERAGE = {} as const satisfies Record<string, Coverage>

/**
 * Where the requirements of the root-internal version-control, orchestration, asking-questions and
 * catch-up skills are carried, with the root rules that name those skills. The skills hold detail
 * the root needs only at the moment each names, so it stays out of the root text every turn reads.
 * The destructive-Git rule rides here too: its root text names the catch-up drop.
 */
const SKILL_MOVES_SHARED = {
  "R-CRITERIA": {
    section: "root/assignments.md",
    phrase: "carries them verbatim in its constraints",
  },
  "R-LIMIT-RECORD": {
    section: "skills/orchestration/SKILL.md",
    phrase: "write it only on a yes",
  },
  "R-CI-OVER-LOCAL": {
    section: "root/assignments.md",
    phrase: "leave the full test suite, builds and repo-wide validation",
  },
  "R-DECIDE-FINAL": {
    section: "root/task-list.md",
    phrase: "The final message ends on the report, with no question mark",
  },
  "R-CRITERIA-DIMENSIONS": {
    section: "skills/orchestration/SKILL.md",
    phrase: "Criteria cover the mergeability dimensions that apply",
  },
  "R-ADAPT-FLOW": {
    section: "skills/orchestration/SKILL.md",
    phrase: "only where a stage needs all of them",
  },
  "R-ADAPT-LOOP": { section: "skills/orchestration/SKILL.md", phrase: "never for a fixed count" },
  "R-ADAPT-SIZE": {
    section: "skills/orchestration/SKILL.md",
    phrase: "dispatch no more writers than the budget accepts",
  },
  "R-AMBIGUOUS": {
    section: "skills/asking-questions/SKILL.md",
    phrase: "ask before acting on any remaining ambiguity",
  },
  "R-ASK": { section: "skills/asking-questions/SKILL.md", phrase: "Ask one decision at a time" },
  "R-ASKING-SKILL": { section: "root/asking.md", phrase: "`asking-questions` skill and follow it" },
  "R-ASKING-SKILL-TRIGGER": {
    carriedBy: "packages/runtime/src/instructions/skill-catalog.ts",
    phrase: "Use before asking the user any question",
  },
  "R-ASSIGNMENT-ROLE": {
    section: "skills/orchestration/SKILL.md",
    phrase: "the role the agent will have",
  },
  "R-BATCH-MECHANICAL": {
    section: "skills/orchestration/SKILL.md",
    phrase: "Give long mechanical work (paging, exporting) to specialists",
  },
  "R-BRIEF": { section: "skills/orchestration/SKILL.md", phrase: "what done means" },
  "R-BRIEF-WRITING": {
    section: "skills/orchestration/SKILL.md",
    phrase: "could a colleague with no context act on it",
  },
  "R-CATCHUP-TRIGGER": {
    carriedBy: "packages/runtime/src/instructions/skill-catalog.ts",
    phrase: "Use when the user asks to catch up on, resume or check in on earlier work",
  },
  "R-CATCHUP-MATTERS": {
    section: "skills/catch-up/SKILL.md",
    phrase: "from the repository and the host, not from memory of the task",
  },
  "R-CATCHUP-DROP": {
    section: "skills/catch-up/SKILL.md",
    phrase: "holyagent-cli intent drop --user-request",
  },
  "R-CATCHUP-CONTINUE": {
    section: "skills/catch-up/SKILL.md",
    phrase: "takes in within 15 seconds",
  },
  "R-CLOUD-CHECKOUT": {
    section: "skills/version-control/SKILL.md",
    phrase: "leave the primary checkout on the assigned branch at its start commit",
  },
  "R-COMMIT-CONVENTION": {
    section: "skills/version-control/SKILL.md",
    phrase: "The target repository's conventions",
  },
  "R-COMMIT-OWNER": {
    section: "skills/version-control/SKILL.md",
    phrase: "Commits and PR text read as the account owner wrote them",
  },
  "R-DESTRUCTIVE-GIT": {
    section: "root/version-control.md",
    phrase: "Destructive Git (a hard reset, a forced clean",
  },
  "R-EVIDENCE": {
    section: "skills/orchestration/SKILL.md",
    phrase: "When human-facing prose needs an independent read",
  },
  "R-LEASE-DIRECT": {
    section: "skills/orchestration/SKILL.md",
    phrase: "that already takes the lease itself",
  },
  "R-MERGE-METHOD": {
    section: "skills/version-control/SKILL.md",
    phrase:
      "Choose the repository method first, then the user’s choice, then HolyAgent’s squash default",
  },
  "R-MERGE-READY": {
    section: "skills/version-control/SKILL.md",
    phrase: "a taste or optional finding never holds it",
  },
  "R-MERGEREVIEW": {
    section: "skills/version-control/SKILL.md",
    phrase: "gets a review of that head before any push",
  },
  "R-MERGEWAIT": {
    section: "root/version-control.md",
    phrase: "standing authorization to merge when ready covers every later PR of the same delivery",
  },
  "R-NOASK-TEST": {
    section: "skills/asking-questions/SKILL.md",
    phrase: "A question whose recommended option you would take anyway is not asked",
  },
  "R-ORCHESTRATION-SKILL": {
    section: "root/assignments.md",
    phrase: "`orchestration` skill before drafting or dispatching the first Assignment",
  },
  "R-ORCHESTRATION-SKILL-TRIGGER": {
    carriedBy: "packages/runtime/src/instructions/skill-catalog.ts",
    phrase: "Use before drafting or dispatching the first Assignment of a piece of work",
  },
  "R-PARALLEL": {
    section: "skills/orchestration/SKILL.md",
    phrase: "each writer in its own git worktree",
  },
  "R-PARALLEL-PLAN": { section: "skills/orchestration/SKILL.md", phrase: "one owner per wave" },
  "R-PHASE-QUESTIONS": {
    section: "skills/asking-questions/SKILL.md",
    phrase: "for the end of a phase",
  },
  "R-QUESTION-MODE": {
    section: "skills/asking-questions/SKILL.md",
    phrase: "does not need the answer",
  },
  "R-REASK": {
    section: "skills/asking-questions/SKILL.md",
    phrase: "preserve settled intent and authorization",
  },
  "R-RECORDS-LIFECYCLE": {
    section: "skills/orchestration/SKILL.md",
    phrase:
      "Start an Assignment before its work begins and close it when its report or end is known",
  },
  "R-RELAYED": {
    section: "skills/asking-questions/SKILL.md",
    phrase: "reach you through another agent",
  },
  "R-REPORT": { section: "skills/orchestration/SKILL.md", phrase: "--report-file <path>" },
  "R-PARALLEL-CHECKS": {
    section: "skills/orchestration/SKILL.md",
    phrase: "The full suite runs once per branch",
  },
  "R-REVIEW-BRIEF": {
    section: "skills/orchestration/SKILL.md",
    phrase: "names the path of the diff file",
  },
  "R-REVIEW-INCREMENTAL": {
    section: "skills/orchestration/SKILL.md",
    phrase: "Review incrementally, with no cap on rounds",
  },
  "R-REVIEW-DEPTH": {
    section: "skills/orchestration/SKILL.md",
    phrase: "Set each review's depth by the risk of the work",
  },
  "R-S-REVIEW-FILE": {
    section: "specialist/working.md",
    phrase: "reads the target repository's `REVIEW.md` when it has one",
  },
  "R-TEST-CHECK": {
    section: "specialist/merge-ready.md",
    phrase: "A useful check runs in one step",
  },
  "R-TEST-KIND": {
    section: "specialist/merge-ready.md",
    phrase: "end-to-end, property-based and differential tests",
  },
  "R-TEST-CHANGE": {
    section: "specialist/merge-ready.md",
    phrase: "Say why an existing test changed",
  },
  "R-STACK": {
    section: "skills/version-control/SKILL.md",
    phrase: "Stack only when the upper PR needs the lower one unmerged",
  },
  "R-VCS-SKILL": {
    section: "root/version-control.md",
    phrase:
      "`version-control` skill before the first branch or worktree, commit, push, PR or merge",
  },
  "R-VCS-SKILL-TRIGGER": {
    carriedBy: "packages/runtime/src/instructions/skill-catalog.ts",
    phrase:
      "Use before creating a branch or worktree, committing, pushing, opening or updating a pull request, merging, or planning a stack",
  },
  "R-WORKFLOW": {
    section: "skills/orchestration/references/workflow-scripts.md",
    phrase: "Write the script inline",
  },
  "R-WORKFLOW-WHEN": {
    section: "skills/orchestration/SKILL.md",
    phrase: "start from the route it recommends",
  },
} as const satisfies Record<string, Coverage>

/** The skill anchors Kimi K3.1, MiniMax M4 and GLM-5.4 share, since their skill text is one. */
const SKILL_MOVES_KIMI = {
  "R-COMMIT-ATOMIC": {
    section: "skills/version-control/SKILL.md",
    phrase: "each commit on a branch is atomic",
  },
  "R-COMMIT-PR": {
    section: "skills/version-control/SKILL.md",
    phrase: "Say what changed and why, how it was checked",
  },
  "R-DISPATCH": { section: "skills/orchestration/SKILL.md", phrase: "records a spawn" },
  "R-EFFORT": { section: "skills/orchestration/SKILL.md", phrase: "heavier for open-ended work" },
  "R-ROUTE": {
    section: "skills/orchestration/SKILL.md",
    phrase: "Pick a specialist whose agent description fits and whose result you can verify",
  },
  "R-TIERS": {
    section: "skills/orchestration/SKILL.md",
    phrase: "Light routes take mechanical and read-only work",
  },
} as const satisfies Record<string, Coverage>

const SKILL_MOVES: Readonly<Record<Family, Readonly<Record<string, Coverage>>>> = {
  "claude-5.5": {
    ...SKILL_MOVES_SHARED,
    "R-COMMIT-ATOMIC": {
      section: "skills/version-control/SKILL.md",
      phrase: "commit on a branch is atomic",
    },
    "R-COMMIT-PR": {
      section: "skills/version-control/SKILL.md",
      phrase: "says what changed and why, how it was checked",
    },
    "R-DISPATCH": { section: "skills/orchestration/SKILL.md", phrase: "A hook records a spawn" },
    "R-EFFORT": {
      section: "skills/orchestration/SKILL.md",
      phrase: "Pass `effort` with each launch by how open-ended the task is",
    },
    "R-ROUTE": {
      section: "skills/orchestration/SKILL.md",
      phrase: "Choose the tier by the task, not by your own model",
    },
    "R-TIERS": {
      section: "skills/orchestration/SKILL.md",
      phrase: "`heavy` is for work that really needs it",
    },
  },
  "gpt-6": {
    ...SKILL_MOVES_SHARED,
    "R-COMMIT-ATOMIC": {
      section: "skills/version-control/SKILL.md",
      phrase: "each commit on a branch is atomic",
    },
    "R-COMMIT-PR": {
      section: "skills/version-control/SKILL.md",
      phrase: "Say what changed and why, how it was checked",
    },
    "R-DISPATCH": { section: "skills/orchestration/SKILL.md", phrase: "records a spawn" },
    "R-EFFORT": { section: "skills/orchestration/SKILL.md", phrase: "heavier for open-ended work" },
    "R-ROUTE": {
      section: "skills/orchestration/SKILL.md",
      phrase: "Pick a specialist whose agent description fits and whose result you can verify",
    },
    "R-TIERS": {
      section: "skills/orchestration/SKILL.md",
      phrase: "Light routes take mechanical and read-only work",
    },
  },
  "gpt-6.2": {
    ...SKILL_MOVES_SHARED,
    "R-COMMIT-ATOMIC": {
      section: "skills/version-control/SKILL.md",
      phrase: "each commit on a branch is atomic",
    },
    "R-COMMIT-PR": {
      section: "skills/version-control/SKILL.md",
      phrase: "Say what changed and why, how it was checked",
    },
    "R-DISPATCH": { section: "skills/orchestration/SKILL.md", phrase: "records a spawn" },
    "R-EFFORT": { section: "skills/orchestration/SKILL.md", phrase: "heavier for open-ended work" },
    "R-ROUTE": {
      section: "skills/orchestration/SKILL.md",
      phrase: "Pick a specialist whose agent description fits and whose result you can verify",
    },
    "R-TIERS": {
      section: "skills/orchestration/SKILL.md",
      phrase: "Light routes take mechanical and read-only work",
    },
  },
  "kimi-k3.1": {
    ...SKILL_MOVES_SHARED,
    ...SKILL_MOVES_KIMI,
  },
  "minimax-m4": { ...SKILL_MOVES_SHARED, ...SKILL_MOVES_KIMI },
  "glm-5.4": { ...SKILL_MOVES_SHARED, ...SKILL_MOVES_KIMI },
}

/** The rules for small machines, each carried by a phrase every family's file holds. */
const SMALL_MACHINE_COVERAGE = {
  "R-OVERFLOW-DIRECT": {
    section: "skills/orchestration/SKILL.md",
    phrase: "do that item yourself",
  },
  "R-SCRATCH-OUTSIDE": {
    section: "shared/writing.md",
    phrase: "outside the project tree, in the scratchpad or the system temp area",
  },
  "R-HILLCLIMB-FRICTION": {
    section: "skills/hillclimb/SKILL.md",
    phrase: "fix on the spot as part of the loop",
  },
} as const

/**
 * Requirement anchors for each family; GPT-6.2 reuses unchanged anchors from GPT-6, and MiniMax M4
 * and GLM-5.4 reuse those of Kimi K3.1, whose text they start from.
 */
export const REQUIREMENT_COVERAGE: Readonly<Record<Family, Readonly<Record<string, Coverage>>>> = {
  "claude-5.5": {
    ...EXISTING_COVERAGE["claude-5.5"],
    ...standaloneSkills("claude-5.5", "the host's effort setting"),
    ...EVIDENCE_AND_STEERING,
    ...CONSOLIDATED,
    "R-PERFORMANCE-ROUTE": {
      section: "root/skills.md",
      phrase:
        "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    },
    ...DELIVERY_COVERAGE,
    ...ANSWER_COVERAGE,
    ...APPROVAL_COVERAGE,
    ...ORCHESTRATION_COVERAGE,
    ...QUALITY_AXES_COVERAGE,
    ...PI_TOOL_NAMES,
    ...PI_NATIVE_TOOLS_CARRIED,
    ...LIBRARIAN_WEB["claude-5.5"],
    ...methodsAndTiers("claude-5.5"),
    ...webDesign("claude-5.5"),
    ...reminder("claude-5.5"),
    ...SMALL_MACHINE_COVERAGE,
    ...ROLE_COVERAGE,
    ...WRITING_COVERAGE,
    ...REVISED["claude-5.5"],
    ...SKILL_MOVES["claude-5.5"],
  },
  "gpt-6": {
    ...EXISTING_COVERAGE["gpt-6"],
    ...standaloneSkills("gpt-6", "<!-- standalone-only -->another agent"),
    ...EVIDENCE_AND_STEERING,
    ...CONSOLIDATED,
    ...DELIVERY_COVERAGE,
    ...ANSWER_COVERAGE,
    ...APPROVAL_COVERAGE,
    ...ORCHESTRATION_COVERAGE,
    ...QUALITY_AXES_COVERAGE,
    ...PI_TOOL_NAMES,
    ...PI_NATIVE_TOOLS,
    ...LIBRARIAN_WEB["gpt-6"],
    ...methodsAndTiers("gpt-6"),
    ...webDesign("gpt-6"),
    ...reminder("gpt-6"),
    ...SMALL_MACHINE_COVERAGE,
    ...ROLE_COVERAGE,
    ...WRITING_COVERAGE,
    ...REVISED["gpt-6"],
    ...SKILL_MOVES["gpt-6"],
  },
  "gpt-6.2": {
    ...EXISTING_COVERAGE["gpt-6"],
    ...standaloneSkills("gpt-6.2", "Set effort and choose parallelism"),
    ...EVIDENCE_AND_STEERING,
    ...CONSOLIDATED,
    ...DELIVERY_COVERAGE,
    ...ANSWER_COVERAGE,
    ...APPROVAL_COVERAGE,
    ...ORCHESTRATION_COVERAGE,
    ...QUALITY_AXES_COVERAGE,
    ...PI_TOOL_NAMES,
    ...PI_NATIVE_TOOLS,
    ...LIBRARIAN_WEB["gpt-6.2"],
    ...methodsAndTiers("gpt-6.2"),
    ...webDesign("gpt-6.2"),
    ...reminder("gpt-6.2"),
    ...SMALL_MACHINE_COVERAGE,
    ...ROLE_COVERAGE,
    ...WRITING_COVERAGE,
    ...REVISED["gpt-6.2"],
    ...SKILL_MOVES["gpt-6.2"],
  },
  "kimi-k3.1": {
    ...EXISTING_COVERAGE["kimi-k3.1"],
    ...standaloneSkills("kimi-k3.1", "the request setting"),
    ...EVIDENCE_AND_STEERING,
    ...CONSOLIDATED,
    "R-PERFORMANCE-ROUTE": {
      section: "root/skills.md",
      phrase:
        "record the starting state (the original baseline, or the empty state plus written criteria for something new)",
    },
    ...DELIVERY_COVERAGE,
    ...ANSWER_COVERAGE,
    ...APPROVAL_COVERAGE,
    ...ORCHESTRATION_COVERAGE,
    ...QUALITY_AXES_COVERAGE,
    ...PI_TOOL_NAMES,
    ...PI_NATIVE_TOOLS,
    ...LIBRARIAN_WEB["kimi-k3.1"],
    ...methodsAndTiers("kimi-k3.1"),
    ...webDesign("kimi-k3.1"),
    ...reminder("kimi-k3.1"),
    ...SMALL_MACHINE_COVERAGE,
    ...ROLE_COVERAGE,
    ...WRITING_COVERAGE,
    ...REVISED["kimi-k3.1"],
    ...SKILL_MOVES["kimi-k3.1"],
  },
  "minimax-m4": {
    ...KIMI_BASED,
    ...standaloneSkills("minimax-m4", "the request setting"),
    ...LIBRARIAN_WEB_KIT,
    ...methodsAndTiers("minimax-m4"),
    ...webDesign("minimax-m4"),
    ...reminder("minimax-m4"),
    ...SMALL_MACHINE_COVERAGE,
    ...ROLE_COVERAGE,
    ...WRITING_COVERAGE,
    ...REVISED["kimi-k3.1"],
    ...SKILL_MOVES["minimax-m4"],
  },
  "glm-5.4": {
    ...KIMI_BASED,
    ...standaloneSkills("glm-5.4", "the request setting"),
    ...LIBRARIAN_WEB_KIT,
    ...methodsAndTiers("glm-5.4"),
    ...webDesign("glm-5.4"),
    ...reminder("glm-5.4"),
    ...SMALL_MACHINE_COVERAGE,
    ...ROLE_COVERAGE,
    ...WRITING_COVERAGE,
    ...REVISED["kimi-k3.1"],
    ...SKILL_MOVES["glm-5.4"],
  },
}
