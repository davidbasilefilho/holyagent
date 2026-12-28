# The skills HolyAgent ships

A skill is a set of instructions that an agent loads only when a situation calls for it, such as opening a pull request or designing a screen. This page is for whoever writes or changes one: which skills exist, where they are written, and how each one reaches Claude Code, Pi and Codex.

Every instruction HolyAgent ships has one source, `packages/runtime/src/instructions/<family>/`. A **family** is a set of instructions written for one kind of model. Its skills are in `<family>/skills/`, and `OWNED_SKILLS` in `packages/runtime/src/instructions/skills.ts` lists them all and says which kinds of agent use each one.

## Change a skill

1. Edit the skill's source in its family. A change of behavior starts in the requirements ([development.md](development.md#instruction-text)).
2. To change when a skill loads, edit its description in `packages/runtime/src/instructions/skill-catalog.ts`. The description says what the skill does and the situation that loads it. Its `when` in `OWNED_SKILLS` states the same situation in the list each agent gets.
3. Run `mise run build` and read the generated copies.

A skill can also carry `references/` (text read only in some cases) and `scripts/` (code the agent runs instead of writing its own). The build copies both. `gui-design` ships `scripts/capture.mjs`, only in the Claude 5.6 family while the design benchmark measures whether it pays.

The build fails when what a host gets differs from the sources: a skill file that is missing, sits in another place or was left over from an older layout. `packages/runtime/src/instructions/distribution.ts` does that check for Claude, Pi and Codex. Nothing else in a host's output may carry skill text.

## The skills

Some skills are **standalone**: they work without the root, the CLI or HolyAgent's state, so you can install them on their own. The others are **root-internal**: they need HolyAgent's state, or serve only the root (the main agent) and its specialists.

| Skill                                       | Kind                    | What it is for                                                                                                                                |
| ------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `common-design`, `gui-design`, `tui-design` | standalone, `design`    | Designing and judging an interface: what all share, then the platform                                                                         |
| `t3code-design`                             | root-internal           | Drawing a visual inside a T3 Code thread: the shape of the answer, the drawing, the frame and the look before showing it                      |
| `dev-server`                                | standalone, `design`    | Something running to look at while designing                                                                                                  |
| `hillclimb`                                 | standalone, `iteration` | Improving something against a baseline, over several trials                                                                                   |
| `delivery`                                  | standalone, `delivery`  | Taking a change from its first branch through its commits, pull request, CI and review to a verified merge                                    |
| `instruction-writing`                       | standalone, `prompting` | Writing and reviewing text that a model reads                                                                                                 |
| `orchestration`                             | root-internal           | What an Assignment and its brief carry, dispatch, routes and agents, the order of work, review rounds, weighing evidence and workflow scripts |
| `catch-up`                                  | root-internal           | Picking up earlier work                                                                                                                       |
| `update`                                    | root-internal           | Updating HolyAgent without losing open work                                                                                                   |
| `state-mode`                                | root-internal           | Where HolyAgent's state lives and how it is kept                                                                                              |
| `methods`                                   | root-internal           | How reviews, visual work, operational tasks and validation runs are done, one reference file for each kind                                    |
| `documentation-lookup`                      | root-internal           | Checking what a library, tool or service may have changed, in the documentation of the version in use                                         |

A new skill is root-internal until someone gives it a category, so it stays private until it has been checked.

### How a skill gets loaded

The root and every specialist that can load skills load the matching one before they act, without waiting to be told. When the root knows that a skill applies, it also names it in the specialist's brief. No skill has `disable-model-invocation`, and `plugin.test.ts` fails if one does. You can also name a skill yourself, such as "hillclimb" or "iterate".

`delivery`, `orchestration`, `catch-up` and `update` hold rules the root needs only at certain moments. They have no kinds, so no specialist loads them.

Loading a skill gives an agent no permission. Your own skills, and those of others, keep the host's normal discovery and permissions.

The rules every turn needs are not a skill. How to steer, ask for approval, ask questions, weigh evidence and accept work are in the root's prompt. Codex has no root agent file, so there they are in the profile's `AGENTS.md`, and the native `dev-server` skill carries the sections on visual work. Judging the evidence and accepting a rendered result belong to the root.

### What a few of them do

**`delivery`** holds how a change is committed, which branch and base it gets and what a pull request says, then brings the pull request to merge-ready by following CI and review on the exact head. It merges only when your words authorize it or the merge stays out of production, then checks that the merge produced what was expected. It can take over someone else's pull request: the original commits stay intact, each correction is a separate commit, and authors and co-authors keep their credit.

**`hillclimb`** fixes the criteria first, using yours as you stated them, and keeps only the gains the evidence supports. Most work takes a light path: set a criterion and a check, try, keep or revert, report. Material, risky or noisy work also gets the baseline, noise and evidence procedure. It runs until the objective is reached, or until nothing left has a real chance, and then says so. It covers performance, security, visuals, behavior, factual accuracy, documentation and new projects. Its `references/` files are read only when their case applies. Three of them are techniques: getting stalled work or a missing check unblocked, making test cases from real history, and an exploratory change that is never merged but whose wins are moved into small verified ones. Ordinary building, fixing and writing, or a single change and check, need no loop.

**`catch-up`** starts from the state. It asks of each open piece whether it still matters: its pull request may be merged or closed, the problem fixed, or something else may have replaced it. What the evidence shows is finished, it closes with the reason, and it settles the sessions whose work is over. Then it brings the records up to date and goes on with the rest, the most urgent first. A question about where the work stands gets its answer first.

**`update`** writes the open work of every session into the state and compares each record with its conversation. Then it updates every integration that is on, names the ones that are off, and settles the sessions it wrote down. When the update fails, it closes none.

**`methods`** holds the rules nobody could guess about a kind of work, one reference for each: the code, test and requirements reviews, the security review, what every review shares, visual work, and operational tasks with render targets and validation runs. A specialist reads the one its brief names. Claude Code briefs name the file by its path, so no agent has to load the list first. On Pi and Codex every specialist can load it. It ships only inside HolyAgent's own packages. Debugging, changes in many places, research and exploring code have no reference: the few lines that matter are in the text every specialist, or every one that edits, already has.

**`documentation-lookup`** is opened by any agent whose work depends on something a library, tool or service may have changed. It uses the Context7 CLI: look up the library, then ask its documentation for the version the project pins, with read-only queries and no login. It uses another provider when the user chose one, and the makers' own sources when Context7 has no answer. Setup installs the CLI, in Claude Code cloud sessions too. It does not configure Context7, sign in or touch your skills, rules or credentials. An agent that can edit files and finds the CLI missing runs `holyagent doctor --fix` and goes on. `ctx7 --help` shows the syntax of the installed version. The rule to look things up even when sure is not in the skill but in the text of every agent, because an agent that feels sure opens no skill.

## Where each host gets them

| Host        | Family                                                   | Where the skills are                                               | How a role loads one                                                                                         |
| ----------- | -------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Claude Code | `claude-5.6` over `claude-5.5`                           | `skills/<name>/SKILL.md` of the plugin, beside the `setup` skill   | The Skill tool, by name (`holyagent:<name>`). The agents that use a skill have the tool                      |
| Pi and T3   | `kimi-k3.1`, `gpt-6`, `gpt-6.2`, `minimax-m4`, `glm-5.4` | `skills/<family>/<name>/SKILL.md` of the package, native Pi skills | The extension adds the folder of the active model's family when Pi looks for resources. Agents read the path |
| Codex       | `gpt-6.2`                                                | `skills/<name>/SKILL.md` of the native plugin                      | The host's own skill discovery                                                                               |

The root gives a visual specialist the native names of `common-design` and of the platform's skill, or the absolute paths of their files on a host that exposes files.

A file in a package does not prove that a running session loaded it. No test here starts a live Claude, Pi or model session, and what a session finds is up to the host.

**Claude Code** looks for a plugin's skills in `skills/`. The `setup` skill sits there too. The root loads it when the SessionStart hook says that setup is incomplete, or when you ask to review or undo the settings. Its short description is part of every session. The [plugin reference](https://code.claude.com/docs/en/plugins-reference#environment-variables) explains how the plugin's folder is filled in inside agent files.

**Pi** lists one family's version of each skill, chosen from the model the session starts or reloads on. If you pick another model later, the prompts change at once and the skills at the next reload. A test loads the generated package through Pi's resource loader next to an unrelated skill of the user, and checks that both are listed.

**Codex** gets the GPT-6.2 skills in the native plugin and in the local skills archive. See [Codex setup](../install/codex-native.md) for the local profile, and the [Cloud guide](../install/codex-cloud.md#personal-account-prepare-the-existing-environment) for the personal environment's Install script.

## Standalone skills

Every host ships the standalone skills twice: inside its HolyAgent package, where they know about the root and its specialists, and on their own, where they do not.

A skill becomes standalone when its `OWNED_SKILLS` entry names a category in the `standalone` field. The four categories, `design`, `iteration`, `delivery` and `prompting`, are defined in one place, `SKILL_CATEGORIES` in `packages/runtime/src/instructions/skills.ts`, with the plugin name and description of each. The build fails when a skill names an unknown category or a category has no skill.

| Host        | What you can install                                                                                                                    | Where it is built                                                                                           | Guide                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Claude Code | One plugin for each category, in the HolyAgent marketplace                                                                              | `packages/integrations/claude/dist/<category>/`                                                             | [Claude Code](../install/claude-code.md#standalone-skills)                 |
| Codex       | The same four plugins, from the local marketplace beside `holyagent`, or with `codex plugin marketplace add davidbasilefilho/holyagent` | `standalone.generated.json` for the local one, `packages/integrations/codex/dist/<category>/` for the other | [Codex setup](../install/codex-native.md#standalone-plugins-without-setup) |
| Pi          | One npm package with all of them, `pi-holyagent-skills`, in the Kimi K3.1 text                                                          | `packages/integrations/pi/dist-standalone/`                                                                 | [npm publishing](npm-publishing.md)                                        |

These hold a manifest and the skills, and no agents, hooks, settings, scripts or CLI. On Pi, install either `holyagent` or `pi-holyagent-skills`. With both, each skill is listed twice.

### One source, two copies

The source of a standalone skill holds both versions of its text, told apart by markers:

- `<!-- holyagent-only -->` to `<!-- /holyagent-only -->` is text for the HolyAgent copy: the root, specialists, Intents, Assignments, the CLI, the question tool or a skill of another plugin.
- `<!-- standalone-only -->` to `<!-- /standalone-only -->` is the neutral wording that replaces it.

A marker alone on its line takes the whole line, and markers also work inside a line. `forVariant` in `skills.ts` keeps the right half for each copy and removes the markers. A marker that is stray, nested or never closed fails the build. Every family uses the same markers, so each host makes its standalone copies from its own family.

Two checks keep the copies honest:

- `checkStandaloneSkills` fails the build when a standalone copy still names a root, a specialist or worker, an Intent, an Assignment, the CLI, HolyAgent or a skill outside its own plugin.
- `scripts/standalone-parity.test.ts` fails when one host ships a skill another lacks, when a copy names the root, or when the copies differ in name, description or sections. Within one family, only the generated note may differ.

Most copies differ in wording, plus a line on Intent and Assignment state in `delivery`. These two differ in what they do:

- **`hillclimb`** in HolyAgent records each of your criteria, complete and not quoted, with `intent update --criterion`, each addition with `--addition` and the starting point with `intent baseline`. Assignments serve those criteria, and the Intent closes against the baseline. If a criterion is unclear, the root asks you through the host's question tool. The standalone copy records nothing and asks in plain words.
- **`delivery`** in HolyAgent also has the commit and pull request wrappers, the state branch and the root's approval rules. The standalone copy uses plain Git, and authorizes no merge and no force push.
