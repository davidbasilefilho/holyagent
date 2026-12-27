import type { Assignment } from "@holyagent/core/domain/assignment.ts"
import type { Intent } from "@holyagent/core/domain/intent.ts"
import type { Project } from "@holyagent/core/domain/project.ts"
import type { SpecialistEntry } from "@holyagent/core/domain/specialists.ts"
import { Effect } from "effect"

/**
 * The environment entry that keeps a spawned CLI or hook from recording telemetry into the
 * developer's real data folder. Every spawn that builds its own environment spreads it; this module
 * also sets it in the test process, so a child that inherits the environment gets it too. The
 * telemetry tests set it to `on` themselves.
 */
export const TELEMETRY_OFF: Readonly<Record<string, string>> = { HOLYAGENT_TELEMETRY: "off" }
Object.assign(process.env, TELEMETRY_OFF)

/** A fixed instant every fixture is relative to. */
export const NOW = "2026-01-02T12:00:00.000Z"

/** The instant `minutes` after NOW. */
export const after = (minutes: number): string =>
  new Date(Date.parse(NOW) + minutes * 60_000).toISOString()

/**
 * The timeout of a test that starts the CLI or a bundle as a process: cold starts of the unbundled
 * CLI stall for long stretches on the slow Windows runners.
 */
export const PROCESS_TIMEOUT_MS = process.platform === "win32" ? 120_000 : 30_000

/** An open Intent at revision 1; override any field. */
export const intent = (over: Partial<Intent> = {}): Intent => ({
  id: "intent-a",
  slug: "ship-it",
  objective: "Ship it",
  requirements: [],
  revision: 1,
  state: "Open",
  createdAt: NOW,
  ...over,
})

/** A Ready writer Assignment on `src/a.ts`; override any field. */
export const assignment = (over: Partial<Assignment> = {}): Assignment => ({
  id: "assignment-a",
  intentId: "intent-a",
  intentRevision: 1,
  roleTask: "Worker.implementation",
  slug: "build-it",
  objective: "Build it",
  state: "Ready",
  scope: [],
  constraints: [],
  criteria: [
    { text: "works", blocking: true, dimension: "behavior" },
    { text: "tidy", blocking: false, dimension: "style" },
  ],
  evidence: ["tests"],
  ownershipPaths: ["src/a.ts"],
  dependencies: [],
  independentFrom: [],
  createdAt: NOW,
  ...over,
})

/** A Running Assignment whose specialist is recorded. */
export const running = (over: Partial<Assignment> = {}): Assignment =>
  assignment({
    state: "Running",
    specialist: { agentId: "agent-1", model: "sonnet", effort: "xhigh", startedAt: NOW },
    ...over,
  })

/** A Succeeded Assignment; pass `accepted` for one the root accepted at that revision. */
export const succeeded = (over: Partial<Assignment> = {}, accepted?: number): Assignment =>
  assignment({
    state: "Succeeded",
    specialist: {
      agentId: "agent-1",
      model: "sonnet",
      effort: "xhigh",
      startedAt: NOW,
      finishedAt: after(5),
    },
    result: "done",
    ...(accepted === undefined
      ? {}
      : {
          acceptance: {
            revision: accepted,
            rationale: "checked",
            criteria: [{ criterion: "works", support: "ran it" }],
            evidence: [{ label: "tests", support: "bun test passed" }],
          },
        }),
    ...over,
  })

/** A project holding the given records. */
export const project = (
  assignments: ReadonlyArray<Assignment> = [],
  intents: ReadonlyArray<Intent> = [intent()],
): Project => ({ intents, assignments })

/** An idle specialist that finished ten minutes ago; override any field. */
export const entry = (over: Partial<SpecialistEntry> = {}): SpecialistEntry => ({
  agentId: "agent-1",
  roleTask: "Worker.implementation",
  model: "sonnet",
  effort: "xhigh",
  assignments: ["assignment-old"],
  related: [],
  paths: ["src/a.ts"],
  domains: ["src"],
  lastFinishedAt: after(-10),
  running: false,
  ...over,
})

/** Runs a pure transition and returns its value. */
export const ok = <A, E>(effect: Effect.Effect<A, E>): A => Effect.runSync(effect)

/** Runs a transition that must be refused and returns the tagged error. */
export const refused = <A, E>(effect: Effect.Effect<A, E>): E => Effect.runSync(Effect.flip(effect))

/** The reference files of `hillclimb`, which its body loads only when their domain applies. */
export const HILLCLIMB_REFERENCES = [
  "building",
  "cleanup",
  "evidence",
  "exploration",
  "factual-written",
  "history-evals",
  "performance",
  "qualities",
  "security-operational",
  "unblock",
  "visual",
]

/**
 * The reference files of `orchestration`: the workflow scripts, read only on a host that offers a
 * workflow tool, and the council, read only while `plan` prints a council list.
 */
export const ORCHESTRATION_REFERENCES = ["council", "workflow-scripts"]

/** The platforms the `gui-design` skill has a reference for. */
export const GUI_REFERENCES = ["desktop", "mobile", "web"]

/** The reference files of `methods`, which hold how each kind of Assignment is done well. */
export const METHODS_REFERENCES = [
  "changes",
  "code-review",
  "debugging",
  "instruction-text",
  "library-documentation",
  "operations",
  "research",
  "reviewing",
  "security-review",
  "visual",
]
