import { Effect, Schema, SchemaGetter, SchemaIssue } from "effect"

/** The kind of specialist: what it is for. */
export const Role = Schema.Literals(["Explorer", "Librarian", "Worker", "Reviewer"])
/** One role. */
export type Role = typeof Role.Type

/** The task kind within a role. */
export const Task = Schema.Literals([
  "map",
  "lookup",
  "trace",
  "research",
  "mechanical",
  "implementation",
  "integration",
  "operations",
  "validation",
  "debugging",
  "visual",
  "code",
  "testing",
  "audit",
  "security",
  "artifact",
])
/** One task kind. */
export type Task = typeof Task.Type

/** The 18 specialists, each a `Role.task` id. */
export const RoleTask = Schema.Literals([
  "Explorer.map",
  "Explorer.lookup",
  "Explorer.trace",
  "Librarian.lookup",
  "Librarian.research",
  "Worker.mechanical",
  "Worker.implementation",
  "Worker.integration",
  "Worker.operations",
  "Worker.validation",
  "Worker.debugging",
  "Worker.visual",
  "Reviewer.visual",
  "Reviewer.code",
  "Reviewer.testing",
  "Reviewer.audit",
  "Reviewer.security",
  "Reviewer.artifact",
])
/** One `Role.task` id. */
export type RoleTask = typeof RoleTask.Type

/**
 * A name from the fixed list of `names`, read without regard to case or surrounding space and
 * decoded to the list's own spelling, so `worker.implementation` is `Worker.implementation`. A text
 * that is none of them is refused with every valid spelling, not the first few. Decode-only: what
 * is stored and printed keeps the strict `names` schema.
 */
export const caseInsensitive = <const L extends ReadonlyArray<string>>(
  names: Schema.Literals<L>,
  what: string,
  /**
   * Reads a text that is no name by case alone: the name it stands for, or the reason it cannot be
   * read (an ambiguous short form), which replaces the generic refusal.
   */
  reading: (
    given: string,
  ) => { readonly name: L[number] } | { readonly refusal: string } | undefined = () => undefined,
) =>
  Schema.String.pipe(
    Schema.decodeTo(names, {
      decode: SchemaGetter.transformEffect((given: string) => {
        const found = names.literals.find(
          (name) => name.toLowerCase() === given.trim().toLowerCase(),
        )
        if (found !== undefined) return Effect.succeed(found)
        const read = reading(given)
        if (read !== undefined && "name" in read) return Effect.succeed(read.name)
        return Effect.fail(
          new SchemaIssue.InvalidValue(
            {
              message:
                read?.refusal ??
                `${what} "${given}" is not known; use one of ${names.literals.join(", ")} (case does not matter)`,
            },
            given,
          ),
        )
      }),
      encode: SchemaGetter.transform((name: L[number]) => name),
    }),
  )

/**
 * Reads a role given as the task alone (`implementation` for `Worker.implementation`) when exactly
 * one specialist has that task; a task several roles share (`visual`, `lookup`) is refused with the
 * specialists it could mean. Nothing for a text that is no task name, and for a full id, which
 * {@link caseInsensitive} reads by case.
 *
 * @example
 *   roleTaskReading("implementation") // { name: "Worker.implementation" }
 */
export const roleTaskReading = (
  given: string,
): { readonly name: RoleTask } | { readonly refusal: string } | undefined => {
  const task = given.trim().toLowerCase()
  const fits = RoleTask.literals.filter((name) => name.slice(name.indexOf(".") + 1) === task)
  const [only] = fits
  if (only === undefined) return undefined
  return fits.length === 1
    ? { name: only }
    : { refusal: `Role "${given}" fits ${fits.join(" and ")}; give the full Role.task` }
}

/**
 * A `Role.task` id as it is given: any case (see {@link caseInsensitive}), or the task alone when
 * one specialist has it (see {@link roleTaskReading}), decoded to {@link RoleTask}.
 */
export const RoleTaskName = caseInsensitive(RoleTask, "Role", roleTaskReading)

/** Model alias a specialist is pinned to. */
export const Model = Schema.Literals(["haiku", "sonnet"])
/** One model alias. */
export type Model = typeof Model.Type

/**
 * The tier of a base agent, which fixes its model: `light` for bounded work, `default` for ordinary
 * work and `heavy` for work that needs the strongest model.
 */
export const Tier = Schema.Literals(["light", "default", "heavy"])
/** One tier. */
export type Tier = typeof Tier.Type

/**
 * The model alias of a base agent: a {@link Model} for the tiers the route table uses, or opus for
 * the heavy tier. It is what a launch records, since the root may launch any tier.
 */
export const AgentModel = Schema.Literals(["haiku", "sonnet", "opus"])
/** One base agent model alias. */
export type AgentModel = typeof AgentModel.Type

/**
 * The model alias each tier runs on, the one place the tiers' models are named. Claude Code's agent
 * files, the route table and the tests all read it.
 */
export const TIER_MODELS = {
  light: "haiku",
  default: "sonnet",
  heavy: "opus",
} as const satisfies Readonly<Record<Tier, AgentModel>>

/** The tier whose model is `model`, the inverse of {@link TIER_MODELS}. */
export const tierOfModel = (model: AgentModel): Tier =>
  Tier.literals.find((tier) => TIER_MODELS[tier] === model) ?? "default"

/**
 * What a base agent can do. A `reader` reads, searches, runs commands and uses the web and never
 * edits. A `writer` edits inside its ownership paths. A `visual` agent is a writer that also
 * inspects renders with the browser and screen tools. An `inspector` is the read-only counterpart
 * of a visual agent: it inspects renders and reads files, and neither edits nor runs commands.
 */
export const AgentKind = Schema.Literals(["reader", "writer", "visual", "inspector"])
/** One kind of base agent. */
export type AgentKind = typeof AgentKind.Type

/** One base agent: a tier of one kind, launched as `holyagent:<name>` in Claude Code. */
export interface BaseAgent {
  /** The agent name, the tier and the kind: `default-writer`. */
  readonly name: string
  readonly tier: Tier
  readonly kind: AgentKind
  /** The model alias of the tier ({@link TIER_MODELS}). */
  readonly model: AgentModel
}

/** The kinds that have no light tier: inspecting a render takes the default model at least. */
const NO_LIGHT: ReadonlySet<AgentKind> = new Set<AgentKind>(["visual", "inspector"])

/**
 * The ten base agents of Claude Code, in the order readers, writers, visual agents, inspectors and,
 * within a kind, light, default and heavy: every tier of every kind except a light visual agent or
 * inspector.
 */
export const BASE_AGENTS: ReadonlyArray<BaseAgent> = AgentKind.literals.flatMap((kind) =>
  Tier.literals
    .filter((tier) => tier !== "light" || !NO_LIGHT.has(kind))
    .map((tier) => ({ name: `${tier}-${kind}`, tier, kind, model: TIER_MODELS[tier] })),
)

/** The base agent called `name`, such as `heavy-writer`; undefined for any other name. */
export const baseAgentNamed = (name: string): BaseAgent | undefined =>
  BASE_AGENTS.find((agent) => agent.name === name)

/** Reasoning effort a specialist is pinned to. */
export const Effort = Schema.Literals(["medium", "high", "xhigh"])
/** One effort level. */
export type Effort = typeof Effort.Type

/**
 * The reasoning effort a launch ran at: the levels the root may pass to a base agent, which reach
 * from `low` to `max` and so beyond the {@link Effort} the route table pins.
 */
export const LaunchEffort = Schema.Literals(["low", "medium", "high", "xhigh", "max"])
/** One effort level of a launch. */
export type LaunchEffort = typeof LaunchEffort.Type

/**
 * The effort the agent file of a Claude Code base agent runs at when its launch passes none. The
 * generated agent files read it, so a launch without an effort is recorded as it really ran.
 */
export const BASE_AGENT_EFFORT: LaunchEffort = "high"

/** A planned profile launch; this records intent, not the model observed by the host. */
export const IntendedLaunch = Schema.Struct({
  host: Schema.Literals(["pi", "claude", "codex"]),
  provider: Schema.String,
  model: Schema.String,
  effort: Schema.String,
  profile: Schema.Literals(["normal", "fast"]),
  evidenceRevision: Schema.optionalKey(Schema.String),
})
/** The requested identity of a profile-selected launch. */
export type IntendedLaunch = typeof IntendedLaunch.Type

/** What an Assignment of a route may change: nothing, or only its ownership paths. */
export const Mutability = Schema.Literals(["ReadOnly", "ScopedWrite"])
/** One mutability. */
export type Mutability = typeof Mutability.Type

/** The invariant the root follows when it dispatches a route. */
export const Independence = Schema.Literals([
  "DisjointWrites",
  "DependenciesTerminal",
  "IndependentReview",
])
/** One independence invariant. */
export type Independence = typeof Independence.Type

/** What a specialist needs beyond reading. */
export const Capability = Schema.Literals(["Search", "Shell", "VisualInspection", "Write"])
/** One capability. */
export type Capability = typeof Capability.Type

/** The tiers a role of the route table runs on: the roles use no heavy tier. */
type RouteTier = Exclude<Tier, "heavy">

/** Everything the runtime enforces about one specialist. */
export interface Route {
  readonly roleTask: RoleTask
  readonly role: Role
  readonly task: Task
  /**
   * The agent name of the role: the role and task in kebab case, as in `worker-implementation`. Pi
   * and Codex launch it, state records are named after it, and Claude Code keeps it for one version
   * as an alias of {@link Route.baseAgent}.
   */
  readonly agent: string
  /** The tier the role runs on, which fixes {@link Route.model}. */
  readonly tier: RouteTier
  /**
   * What the role's base agent can do, from the role's mutability and capabilities. It is not
   * called `kind`, which marks a profile routing decision in a dispatch result.
   */
  readonly agentKind: AgentKind
  /** The Claude Code base agent that launches the role: its tier and kind, as `default-writer`. */
  readonly baseAgent: string
  readonly model: Model
  readonly effort: Effort
  readonly mutability: Mutability
  readonly independence: Independence
  readonly capabilities: ReadonlyArray<Capability>
}

type Spec = Omit<Route, "roleTask" | "agent" | "model" | "agentKind" | "baseAgent">

const spec = (
  role: Role,
  task: Task,
  tier: RouteTier,
  effort: Effort,
  mutability: Mutability,
  independence: Independence,
  capabilities: ReadonlyArray<Capability> = [],
): Spec => ({ role, task, tier, effort, mutability, independence, capabilities })

/**
 * The kind of base agent that carries a role: a visual one when the role inspects renders and may
 * change files, an inspector when it inspects renders and may not (a read-only visual role stays
 * read-only on every host), a writer when it may change files and a reader otherwise.
 */
const kindOf = (spec: Spec): AgentKind =>
  spec.capabilities.includes("VisualInspection")
    ? spec.mutability === "ScopedWrite"
      ? "visual"
      : "inspector"
    : spec.mutability === "ScopedWrite"
      ? "writer"
      : "reader"

/**
 * The role table. The tier of a role picks its model ({@link TIER_MODELS}: light haiku, default
 * sonnet; no role needs heavy, which the root picks per launch) and the efforts run medium to
 * xhigh, so the choice per role is between those: the light roles and Reviewer.audit (R-ROUTE sends
 * the read-only checks of work against requirements to the light routes) run on light and every
 * other role on default, at xhigh. The index at max, from each component's own publisher, is 60.12
 * for Sonnet 5.5 and 43.68 for Haiku 5.5 (no component but FrontierCode exists below max). The
 * effort comes from FrontierCode 2.0 per level (1 of the index's 3 components) crossed with the
 * MyPriors cost per task: Sonnet scores 36.5 at xhigh against 22.95 at high, and the arena boards
 * that carry effort rows put Sonnet xhigh above high (WebDev 1772 against 1713); Haiku steps up
 * from medium to xhigh because each step (34,674 and 20,994 FrontierCode points per dollar) buys
 * points more cheaply than Sonnet's best (4,714), at $0.000575 per task against $0.00025 at medium.
 * The per-role records are in docs/reference/routing-evidence.md.
 */
const SPECS: Readonly<Record<RoleTask, Spec>> = {
  "Explorer.map": spec("Explorer", "map", "light", "xhigh", "ReadOnly", "DisjointWrites"),
  "Explorer.lookup": spec("Explorer", "lookup", "light", "xhigh", "ReadOnly", "DisjointWrites"),
  "Explorer.trace": spec(
    "Explorer",
    "trace",
    "default",
    "xhigh",
    "ReadOnly",
    "DependenciesTerminal",
  ),
  "Librarian.lookup": spec("Librarian", "lookup", "light", "xhigh", "ReadOnly", "DisjointWrites", [
    "Search",
  ]),
  "Librarian.research": spec(
    "Librarian",
    "research",
    "default",
    "xhigh",
    "ReadOnly",
    "DependenciesTerminal",
    ["Search"],
  ),
  "Worker.mechanical": spec(
    "Worker",
    "mechanical",
    "light",
    "xhigh",
    "ScopedWrite",
    "DisjointWrites",
    ["Write"],
  ),
  "Worker.implementation": spec(
    "Worker",
    "implementation",
    "default",
    "xhigh",
    "ScopedWrite",
    "DisjointWrites",
    ["Write"],
  ),
  "Worker.integration": spec(
    "Worker",
    "integration",
    "default",
    "xhigh",
    "ScopedWrite",
    "DependenciesTerminal",
    ["Write"],
  ),
  "Worker.operations": spec(
    "Worker",
    "operations",
    "light",
    "xhigh",
    "ScopedWrite",
    "DisjointWrites",
    ["Shell"],
  ),
  "Worker.validation": spec(
    "Worker",
    "validation",
    "light",
    "xhigh",
    "ReadOnly",
    "DependenciesTerminal",
    ["Shell"],
  ),
  "Worker.debugging": spec(
    "Worker",
    "debugging",
    "default",
    "xhigh",
    "ScopedWrite",
    "DependenciesTerminal",
    ["Write"],
  ),
  "Worker.visual": spec("Worker", "visual", "default", "xhigh", "ScopedWrite", "DisjointWrites", [
    "Write",
    "VisualInspection",
  ]),
  "Reviewer.visual": spec(
    "Reviewer",
    "visual",
    "default",
    "xhigh",
    "ReadOnly",
    "IndependentReview",
    ["VisualInspection"],
  ),
  "Reviewer.code": spec("Reviewer", "code", "default", "xhigh", "ReadOnly", "IndependentReview"),
  "Reviewer.testing": spec(
    "Reviewer",
    "testing",
    "default",
    "xhigh",
    "ReadOnly",
    "IndependentReview",
    ["Shell"],
  ),
  "Reviewer.audit": spec("Reviewer", "audit", "light", "xhigh", "ReadOnly", "IndependentReview"),
  "Reviewer.security": spec(
    "Reviewer",
    "security",
    "default",
    "xhigh",
    "ReadOnly",
    "IndependentReview",
  ),
  "Reviewer.artifact": spec(
    "Reviewer",
    "artifact",
    "default",
    "xhigh",
    "ReadOnly",
    "IndependentReview",
  ),
}

/** The route of a specialist. */
export const routeFor = (roleTask: RoleTask): Route => {
  const own = SPECS[roleTask]
  const kind = kindOf(own)
  return {
    roleTask,
    agent: `${own.role}-${own.task}`.toLowerCase(),
    agentKind: kind,
    baseAgent: `${own.tier}-${kind}`,
    model: TIER_MODELS[own.tier],
    ...own,
  }
}

/**
 * The end of the agent name of a specialist launched for an Assignment that carries the screen
 * capability on a machine with a graphical session: `worker-implementation-screen`. The Pi package
 * ships one such agent file for each specialist, with the screen tools added to its own, since a
 * launcher can grant tools only through the agent file.
 */
export const SCREEN_AGENT_SUFFIX = "-screen"

/**
 * The end of the agent name of a screen specialist on a headless machine (a cloud session, CI, no
 * display): `worker-implementation-headless-screen`. Its file lists the headless browser's tools
 * and no computer-use or browse tools, since the machine has no desktop to drive. It also ends in
 * {@link SCREEN_AGENT_SUFFIX}.
 */
export const HEADLESS_SCREEN_AGENT_SUFFIX = `-headless${SCREEN_AGENT_SUFFIX}`

/**
 * The form of the machine a screen specialist runs on, which picks the agent file it is launched
 * as.
 */
export type ScreenForm = "headless" | "normal"

/**
 * The agent name a specialist is launched as: the route's own, or with {@link SCREEN_AGENT_SUFFIX}
 * (`form` `normal`, the default) or {@link HEADLESS_SCREEN_AGENT_SUFFIX} (`headless`) for an
 * Assignment that carries the screen capability.
 */
export const agentFor = (
  route: Route,
  screen: boolean | undefined,
  form: ScreenForm = "normal",
): string =>
  screen === true
    ? `${route.agent}${form === "headless" ? HEADLESS_SCREEN_AGENT_SUFFIX : SCREEN_AGENT_SUFFIX}`
    : route.agent

/**
 * Every agent name an Assignment may be launched as: with the screen capability, its name in each
 * screen form (the Pi package's, since only Pi has the capability); otherwise the route's own name
 * and every Claude Code base agent of the route's kind. The root picks the tier per launch, so the
 * route's own tier ({@link Route.baseAgent}) is a recommendation and a launch on another tier of
 * the same kind is valid; a launch of another kind is not, since the kind fixes the tools (a reader
 * cannot edit files, a writer and a visual agent can, an inspector can neither edit files nor run
 * commands, and a read-only visual role is offered the inspectors only).
 */
export const agentsFor = (route: Route, screen: boolean | undefined): ReadonlyArray<string> =>
  screen === true
    ? [agentFor(route, true, "normal"), agentFor(route, true, "headless")]
    : [
        route.agent,
        ...BASE_AGENTS.filter(({ kind }) => kind === route.agentKind).map(({ name }) => name),
      ]

/** Whether an agent name is a headless screen specialist's ({@link HEADLESS_SCREEN_AGENT_SUFFIX}). */
export const isHeadlessScreenAgent = (agent: string | undefined): boolean =>
  agent?.endsWith(HEADLESS_SCREEN_AGENT_SUFFIX) === true

/** The 18 routes, in the order of {@link RoleTask}. */
export const ROUTES: ReadonlyArray<Route> = RoleTask.literals.map(routeFor)

/**
 * The base agent each role's own agent name is an alias of, for one version: Claude Code keeps an
 * agent file under the old name (`worker-implementation`) that runs as the base agent of the role's
 * capability and tier (`default-writer`), so a resumed Intent or workflow that names the old agent
 * still launches.
 */
export const BASE_AGENT_ALIASES: Readonly<Record<string, string>> = Object.fromEntries(
  ROUTES.map((route) => [route.agent, route.baseAgent]),
)

/**
 * What each role does, in one sentence: the root reads it in the description of the role's agent
 * file (the per-role agents of Pi and Codex), which opens its prompt with it too. Claude Code's
 * aliases carry a fixed description instead.
 */
export const ROLE_PURPOSES: Readonly<Record<RoleTask, string>> = {
  "Explorer.map":
    "Map repository structure and component ownership: the relevant paths, responsibilities and boundaries, backed by source evidence.",
  "Explorer.lookup":
    "Find a specific source definition, reference or fact, and return it with its paths and supporting evidence.",
  "Explorer.trace":
    "Explain a concrete behavior across its components or runtime path: follow it end to end and identify the contracts and evidence along the way.",
  "Librarian.lookup":
    "Answer a focused question about project, library, tool or product documentation (the host's included) from authoritative material, and cite the evidence.",
  "Librarian.research":
    "Investigate a bounded question using authoritative sources, and separate sourced facts from inference.",
  "Worker.mechanical":
    "Apply a specified mechanical source transformation consistently and check the resulting changes.",
  "Worker.implementation":
    "Implement an accepted feature or behavior as a cohesive, scoped change using existing abstractions, with the acceptance criteria shown and meaningful regression evidence.",
  "Worker.integration":
    "Connect completed components across a named integration boundary, and verify that they work together as specified.",
  "Worker.operations":
    "Perform a specified local build or operational task and report its observable result.",
  "Worker.validation":
    "Check whether stated acceptance criteria are met with focused real checks, and report their exact outcomes.",
  "Worker.debugging":
    "Diagnose and repair a concrete failure or unexpected behavior whose cause is unknown, from evidence.",
  "Worker.visual":
    "Change a rendered interface or interaction, inspect the result at relevant viewports and states, and repair the material discrepancies until the inspection is clean.",
  "Reviewer.visual":
    "Independently assess rendered output against the request's visual and interaction criteria, and report observed evidence or blockers.",
  "Reviewer.code":
    "Review code behavior for correctness and regressions against the merge-ready bar, and substantiate each true blocker.",
  "Reviewer.testing":
    "Assess whether tests cover the changed behavior and the acceptance criteria, and identify uncovered criteria with the evidence that would close each gap.",
  "Reviewer.audit":
    "Compare a change against its stated requirements, and separate substantiated discrepancies from verified behavior.",
  "Reviewer.security":
    "Assess a change for security vulnerabilities: trace relevant sources to sinks and substantiate each finding.",
  "Reviewer.artifact":
    "Review an artifact (a document, page, configuration, generated file, prompt or other deliverable) for correctness and completeness against its acceptance criteria, and report evidence-backed gaps.",
}

/** True when Assignments of the route may change files, so they own paths. */
export const isWriter = (roleTask: RoleTask): boolean =>
  SPECS[roleTask].mutability === "ScopedWrite"

/** True when the route reviews work, so it must be independent from that work. */
export const isReviewer = (roleTask: RoleTask): boolean => SPECS[roleTask].role === "Reviewer"
