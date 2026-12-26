# The shared core

`@holyagent/core` is the part of HolyAgent that every integration shares. It creates and dispatches work, reads settings and keeps the state. You need this page when you add a host, or change how one calls the core.

Two words appear throughout. An **Intent** is a recorded piece of work, and an **Assignment** is a bounded part of it given to a specialist.

The package is private to this workspace. It runs on Node as well as Bun, and nothing in it calls the HolyAgent CLI. Its operations are Effect values, so you `yield *` them:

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

Every operation takes `(context, input)` and returns a structured result or a tagged failure. The CLI does no more than turn flags and stdin into these inputs, and results into text.

## What it exports

| Export                                                               | What it is for                                                                                                    |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `makeContext`, `executionConfig`                                     | Build the context every operation takes, and read the execution settings                                          |
| `loadHolyagentConfig`, `loadConfigWithSource`                        | Read the configuration                                                                                            |
| `stateDirectory`, `resolveState`                                     | Find the state                                                                                                    |
| `intent`, `assignment`                                               | The operations on Intents and Assignments. Each has a `schemas` object with the strict Effect schema of its input |
| `plan`, `status`, `reconcile`, `handoff`, `stateMode`, `stateBranch` | The overview operations, with their inputs in `overviewSchemas`                                                   |
| `migrate`                                                            | Moves older state, with `migrationSchema`                                                                         |
| `setup`, `vcs`                                                       | Installation and version control, with strict schemas                                                             |

Some behavior is easy to miss:

- `assignment.dispatch` returns `{ assignment, directive, briefPath, prompt, agent, launch }`. `launch` holds the selected model and effort, and the ranking diagnostics when the run is profiled.
- `assignment.start` starts a Ready Assignment as the root's own direct work, with no brief or launch. It refuses a Reviewer and any Assignment that names `independentFrom`, because an independent specialist judges those.
- `intent.create` and `intent.update` take a goal's criteria, additions and assumptions, and `intent.baseline` records where the goal started ([the agent CLI](../guide/agent-cli-output.md#goal)). A criterion's `text` is stored as given, with `kind`, `threshold` and `stretch` as fields of their own. The `[kind|threshold|stretch]` marker belongs to the CLI's flags. Two criteria whose text is the same after normalization are refused, and so is an edit that changes nothing.
- An Assignment draft may name the goal criteria it `serves`. Accepting it then records the support for each.
- `stateMode` and `stateBranch` read a setting, or write it when you pass a `scope` of `user` or `clone`.
- `handoff` only reads, and it refuses state it is not sure of.

## What a host must provide

`makeContext` accepts only data the host itself trusts: the working directory, the environment, the kind of host, an `authorize` callback, whether a workflow tool was observed, and the first-pass review prompts. Pi must supply the prompts of its two first-pass review roles, and a dispatch fails when one is missing. Making a context resolves settings and creates no state.

**None of this may come from a model.** You cannot build the authority from model input, an agent's name or the environment alone, and no input schema has a field for it.

`authorize` receives the name of a capability and answers whether it is allowed now. Your callback must:

- be synchronous and have no side effects, because migration also uses it as a last check before it writes;
- deny a capability it does not know or cannot enforce;
- follow the host when it takes a permission away.

It is asked on every operation, and again under the state lock before anything changes. Creating or migrating state also needs the `state.initialize` capability, which is checked again under the locks. Without it, reads use whatever state exists, and may leave out state that was not created or migrated yet. A write that might have to create state needs it.

A capability is not proof that a person approved something. The Pi adapter must still enforce its own gates: the root launch capability, the configured lifecycle, the model registry and approval of privileged operations. A list of evidence in the configuration is also only an allowlist, and does not prove that an account can use a model.

If you call `resolveState` yourself with a custom authorization Effect, supply a synchronous final check too. Without one, it fails before it can change state.

### Setup and version control

`setup` needs a `Shell` service. `vcs` needs `Git`, a trusted state adapter and, for pull requests, `GitHub`. Both use the `FileSystem` service, which defaults to Node's file operations. The state adapter can bring its own reader.

Live services for Node exist, but the host has to limit their working directory, environment, files, processes and GitHub access to what it is allowed to do. The core checks authority at the start of each operation. Taking it away midway, and permissions for each effect, are up to the services you inject.

## Who owns each command

| Commands                                                            | Where they live                                                                                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Intents, Assignments, briefs and reports                            | Core. The CLI and Pi adapt input and output                                                                                                                              |
| Plan, status, reconcile, handoff, reading the state mode, migration | Core. Pi refuses to change the state mode until it can ask for an equivalent approval                                                                                    |
| Setup and doctor                                                    | Core installs and diagnoses through the `Shell` service. The CLI parses flags, asks the interactive questions and prints the result. Pi's native tools do not offer them |
| Commits, identity and pull requests                                 | Core applies the message rules, talks to Git and GitHub and records state. The CLI parses flags and prints. Pi does not offer them                                       |
| Hooks                                                               | The runtime reads the host's payloads and handles the events. The launch hook still changes state through the core, under the state lock, with its own checks            |
| Setup screen and browser server                                     | The runtime. The browser server is a long-lived stdio process, with no generic native adapter                                                                            |

Pi profiles launch agents directly, because the pinned workflow resolver can fall back to another provider. Profile decisions themselves are made in the core.

## If a migration is interrupted

A journal records a migration before the state branch changes. The next operation that has the authority checks it and finishes it. Until then:

- a read-only operation refuses an unfinished migration;
- a read that overlaps one fails, and you can try it again;
- a conflicting change to the source or the target stops the recovery, so a person can look.

Migration keeps the source files that Git tracks, staged and unstaged versions apart, for you to reconcile. Migrated files that were untracked and did not change can be removed.

You can cancel an operation while it prepares a file. The preparation may finish in the background and remove its private temporary file, after checking that it is still the same file. It cannot publish a target or remove a source. Git commands and worktree checkouts can be interrupted too.

These checks do not protect against another program changing the files at the same time. Files the core writes stay local, and a report's file name must be a valid Assignment id.
