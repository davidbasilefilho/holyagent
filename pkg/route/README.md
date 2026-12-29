# route

Chooses which agent does a piece of work, on which model and at which effort: on Claude Code, Codex, Antigravity and Pi,
and in T3 Code by what is left of the plans the person pays for.

```blood
let places = route.places_for(role, plans)?                       // where T3 Code can run it, with what is left there
let chosen = route.choose(places, role, .Claude, .None)?          // the best place, or the one that was asked for
let agent = route.installed_agent(chosen.host, role)              // the agent that setup made there
let target = chosen.target(.Claude, role, agent.name)             // the `target` of `delegate_task`
```

| Part            | Has                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------- |
| `AgentHost`     | The programs an agent works in, and what each calls its own things                        |
| `Place`, `Room` | A place in T3 Code, with what is left of its plan and how fast that is used               |
| `PiSettings`    | What the config says of Pi; `launch(role)` gives the model there                          |
| `tables.blood`  | Who does which work, on what, as `mise run build` writes it from the tables in TypeScript |

The limits of a plan are read from the files of T3 Code, of which nothing else is decoded. `places_for` fails with
`Unknown` where only another program can tell: the models that Pi is signed in to, or the price of the plan of Claude
when only other plans have one. `tests/both.test.ts` holds every choice against the one of the TypeScript version.
