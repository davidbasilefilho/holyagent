# The shared core (`@holyagent/core`)

`@holyagent/core` is the private workspace package shared by every HolyAgent integration. It runs on both Bun and Node.js, never spawns `holyagent-cli`, and exposes Effect operations taking `(context, input)` and returning typed values or tagged errors. `pkg/core/blood` holds the same operations for [the program in Blood](aot-builds.md); a request it does not know comes back to this package, so a change to behavior goes into both.

```ts
const context =
  yield *
  makeContext({
    cwd,
    env,
    host: "pi",
    authorize,
    workflowsAvailable: false,
    firstPass: { "Reviewer.code": codePrompt, "Reviewer.security": securityPrompt },
  })
const result = yield * assignment.dispatch(context, draft)
```

## Main exports

| Export                                                               | Purpose                                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `makeContext`, `executionConfig`                                     | Build trusted host context and read execution settings                 |
| `loadHolyagentConfig`, `loadConfigWithSource`                        | Load and validate merged user + project `config.json`                  |
| `stateDirectory`, `resolveState`                                     | Locate and initialize `.holyagent/` state                              |
| `intent`, `assignment`                                               | Intent and Assignment operations with strict Effect `.schemas`         |
| `plan`, `status`, `reconcile`, `handoff`, `stateMode`, `stateBranch` | Overview and state-mode operations (`overviewSchemas`)                 |
| `migrate`                                                            | Atomic legacy `.holyclaude`/`.holycodex` migration (`migrationSchema`) |
| `setup`, `vcs`                                                       | Setup/doctor and VCS commit/PR/identity operations with strict schemas |

Key details:

- `assignment.dispatch` returns `{ assignment, directive, briefPath, prompt, agent, launch }`.
- `assignment.start` starts a Ready Assignment as direct root work (refusing Reviewers and Assignments with `independentFrom`).
- `intent.create` / `intent.update` store each goal criterion's `text`, `kind`, `target`, and `stretch` as separate fields (decoding pre-0.5.2 `threshold` as `target`; the `[kind|target|stretch]` syntax belongs to the CLI). Duplicate normalized criteria and no-op edits are refused.
- `assignment` drafts may specify `serves` (goal criterion ids), verified on acceptance.

## Host trust boundary

`makeContext` accepts only host-trusted values (`cwd`, `env`, `host`, synchronous `authorize` callback, `workflowsAvailable`, and first-pass review prompts—required on Pi). None of these may come from model input.

- `authorize(capability)` must be synchronous, side-effect-free, and deny unknown or unenforceable capabilities. It runs before each operation and again under the state lock (state creation/migration also checks `state.initialize`).
- `setup` requires a `Shell` service; `vcs` requires `Git`, a trusted state adapter, and `GitHub` for PRs; both use `FileSystem`. Hosts must scope injected live services to permitted directories, env vars, and credentials.

## Ownership split

- **Core:** Intents, Assignments, briefs, reports, `plan`, `status`, `reconcile`, `handoff`, `stateMode`, `migrate`, `setup`, `doctor`, `vcs`, and routing profiles.
- **Runtime:** CLI flag parsing/TOON formatting, hook payload handling, setup TUI, telemetry, and `browser-server`.
- **Integrations:** host packaging, native tool adapters (Pi skips `setup`, `doctor`, `vcs`, and state-mode writes), and host-specific gates.

## Interrupted migrations

`migrate` journals before modifying state. Subsequent authorized operations complete or recover it; read-only operations refuse unfinished migrations, and conflicting source/target edits stop recovery for manual review.
