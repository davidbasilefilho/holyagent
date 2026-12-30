import { Effect, Schema, SchemaGetter, SchemaIssue } from "effect"

import { COUNCIL_INTEGRATIONS } from "../config/integrations.ts"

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

/** The 18 roles, each a `Role.task` id: what an Assignment asks of the base agent that runs it. */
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

/**
 * The tier of a base agent, which fixes its model and the effort it starts at: `default` is the
 * cheaper model for settled work that is easy to check, and `heavy` the stronger one for work that
 * leaves something to judge.
 */
export const Tier = Schema.Literals(["default", "heavy"])
/** One tier. */
export type Tier = typeof Tier.Type

/**
 * A tier as a record holds it, the lowest first. Up to 0.6.17 there were three: `light` ran what
 * `default` runs now, and `default` the stronger model. The model beside the tier tells them
 * apart.
 */
export const RecordedTier = Schema.Literals(["light", ...Tier.literals])
/** One recorded tier. */
export type RecordedTier = typeof RecordedTier.Type

/**
 * The model alias of a base agent, which a route pins and a launch records. No tier runs haiku now
 * ({@link TIER_MODELS}); it stays because recorded launches hold it.
 */
export const AgentModel = Schema.Literals(["haiku", "sonnet", "opus"])
/** One base agent model alias. */
export type AgentModel = typeof AgentModel.Type

/** Reasoning effort a specialist is pinned to. Only Claude Code's routes use `low`. */
export const Effort = Schema.Literals(["low", "medium", "high", "xhigh"])
/** One effort level. */
export type Effort = typeof Effort.Type

/**
 * The model alias each tier runs on, the one place the tiers' models are named. Claude Code's agent
 * files, the route table and the tests all read it. Tiers may share a model, so a model does not
 * tell the tier: a launch records its tier beside its model.
 */
export const TIER_MODELS = {
  default: "sonnet",
  heavy: "opus",
} as const satisfies Readonly<Record<Tier, AgentModel>>

/**
 * The root's effort per model, which only a per-model `modelSettings` entry sets: Claude Code
 * ignores the root agent's own `effort` on the main thread, a plugin cannot ship settings, and a
 * top-level `effortLevel` does not apply to Opus 5.5 and later. Opus 5.6 (what `opus` resolves to)
 * runs the root at medium, Opus 5.5 and Fable 5.2 at high, and Sonnet 5.6 and 5.5, the lighter
 * roots, at xhigh. An explicit setup run writes each, replacing a different value; between runs
 * nothing reverts it, so the model and the effort stay the user's to change.
 */
export const ROOT_EFFORTS = {
  "claude-opus-5-6": "medium",
  "claude-opus-5-5": "high",
  "claude-fable-5-2": "high",
  "claude-sonnet-5-6": "xhigh",
  "claude-sonnet-5-5": "xhigh",
} as const

/**
 * The effort each tier runs at when its launch passes none. The agent files, the route table and
 * the launch record all read it, so a launch without an effort is recorded as it really ran.
 */
export const TIER_EFFORTS = {
  default: "low",
  heavy: "low",
} as const satisfies Readonly<Record<Tier, Effort>>

/**
 * What a base agent can do. A `reader` reads, searches, runs commands and uses the web and never
 * edits. A `writer` edits inside its ownership paths. A `visual` agent is a writer that also
 * inspects renders with the browser and screen tools. An `inspector` is the read-only counterpart
 * of a visual agent: it inspects renders and reads files, and neither edits nor runs commands.
 */
export const AgentKind = Schema.Literals(["reader", "writer", "visual", "inspector"])
/** One kind of base agent. */
export type AgentKind = typeof AgentKind.Type

/** One base agent: a tier of one kind. A host launches it under its own form of the name. */
export interface BaseAgent {
  /** The agent name, the tier and the kind: `default-writer`. */
  readonly name: string
  readonly tier: Tier
  readonly kind: AgentKind
  /** Claude Code's model alias of the tier ({@link TIER_MODELS}). */
  readonly model: AgentModel
  /** Claude Code's effort of the tier ({@link TIER_EFFORTS}). */
  readonly effort: Effort
}

/** The kinds that have no default tier: a render always takes judgment. */
const HEAVY_ONLY: ReadonlySet<AgentKind> = new Set<AgentKind>(["visual", "inspector"])

/**
 * The six base agents every host ships, in the order readers, writers, visual agents, inspectors
 * and, within a kind, default and heavy: every tier of every kind except a default visual agent or
 * inspector.
 */
export const BASE_AGENTS: ReadonlyArray<BaseAgent> = AgentKind.literals.flatMap((kind) =>
  Tier.literals
    .filter((tier) => tier !== "default" || !HEAVY_ONLY.has(kind))
    .map((tier) => ({
      name: `${tier}-${kind}`,
      tier,
      kind,
      model: TIER_MODELS[tier],
      effort: TIER_EFFORTS[tier],
    })),
)

/**
 * The base agent an agent name stands for: its own name (`heavy-writer`), the name with a screen
 * suffix ({@link SCREEN_AGENT_SUFFIX}), or a name an agent had in an earlier version
 * ({@link BASE_AGENT_ALIASES}), which records and resumed sessions still hold; undefined for any
 * other name.
 */
export const baseAgentNamed = (name: string): BaseAgent | undefined => {
  const plain = name.replace(/(?:-headless)?-screen$/, "")
  const current = BASE_AGENT_ALIASES[plain] ?? plain
  return BASE_AGENTS.find((agent) => agent.name === current)
}

/**
 * The reasoning effort a launch ran at: the levels the root may pass to a base agent, which reach
 * from `low` to `max` and so beyond the {@link Effort} the route table pins.
 */
export const LaunchEffort = Schema.Literals(["low", "medium", "high", "xhigh", "max"])
/** One effort level of a launch. */
export type LaunchEffort = typeof LaunchEffort.Type

/**
 * A planned profile launch; this records intent, not the model observed by the host. Its host is
 * one whose models HolyAgent chooses, which `agy`, whose specialists run on the root's, is not.
 */
export const IntendedLaunch = Schema.Struct({
  host: Schema.Literals(COUNCIL_INTEGRATIONS),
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

/** Everything the runtime enforces about one specialist. */
export interface Route {
  readonly roleTask: RoleTask
  readonly role: Role
  readonly task: Task
  /**
   * The role and task in kebab case, as in `worker-implementation`, which state records are named
   * after. Agents had these names before the base agents; {@link Route.baseAgent} is what a host
   * launches.
   */
  readonly agent: string
  /** The tier the role runs on, which fixes {@link Route.model} and {@link Route.effort}. */
  readonly tier: Tier
  /**
   * What the role's base agent can do. It is not called `kind`, which marks a profile routing
   * decision in a dispatch result.
   */
  readonly agentKind: AgentKind
  /** The base agent that runs the role: its tier and kind, as `default-writer`. */
  readonly baseAgent: string
  readonly model: AgentModel
  readonly effort: Effort
  readonly mutability: Mutability
  readonly independence: Independence
}

type Spec = Pick<Route, "role" | "task" | "tier" | "agentKind" | "independence">

const spec = (
  role: Role,
  task: Task,
  tier: Tier,
  agentKind: AgentKind,
  independence: Independence,
): Spec => ({ role, task, tier, agentKind, independence })

/** The kinds whose agents change files, so their Assignments own paths. */
const EDITING: ReadonlySet<AgentKind> = new Set<AgentKind>(["writer", "visual"])

/**
 * The role table. The tier of a role picks its model ({@link TIER_MODELS}) and its effort
 * ({@link TIER_EFFORTS}): lookups, maps, research, mechanical work, operations, validation and
 * Reviewer.audit (R-ROUTE sends the read-only checks of work against requirements to the cheaper
 * routes) run on default, and every role that judges on heavy. The root may pick heavy for other
 * work, with a reason. A new Worker.implementation draft dispatched without decides moves to
 * Worker.mechanical (default); passing decides keeps it on heavy and appends the text to its
 * objective. `assignment create`, `plan` and `assignment dispatch --id` keep the role they are
 * given.
 *
 * The tiers are the maintainer's decision of 2026-12-29. Heavy had come down to low as well, so it
 * ran what default ran, and two tiers say the same as three: Sonnet 5.6 at low (52.5 for $0.0066 on
 * the Coding Agent Index, estimated below max, and the MyPriors plan cost per task) and Opus 5.6 at
 * low (63.5 for $0.0124; medium has 63.7 for $0.0139). The derivation and the per-role records are
 * in docs/reference/routing-evidence.md.
 */
const SPECS: Readonly<Record<RoleTask, Spec>> = {
  "Explorer.map": spec("Explorer", "map", "default", "reader", "DisjointWrites"),
  "Explorer.lookup": spec("Explorer", "lookup", "default", "reader", "DisjointWrites"),
  "Explorer.trace": spec("Explorer", "trace", "heavy", "reader", "DependenciesTerminal"),
  "Librarian.lookup": spec("Librarian", "lookup", "default", "reader", "DisjointWrites"),
  "Librarian.research": spec("Librarian", "research", "default", "reader", "DependenciesTerminal"),
  "Worker.mechanical": spec("Worker", "mechanical", "default", "writer", "DisjointWrites"),
  "Worker.implementation": spec("Worker", "implementation", "heavy", "writer", "DisjointWrites"),
  "Worker.integration": spec("Worker", "integration", "heavy", "writer", "DependenciesTerminal"),
  "Worker.operations": spec("Worker", "operations", "default", "writer", "DisjointWrites"),
  "Worker.validation": spec("Worker", "validation", "default", "reader", "DependenciesTerminal"),
  "Worker.debugging": spec("Worker", "debugging", "heavy", "writer", "DependenciesTerminal"),
  "Worker.visual": spec("Worker", "visual", "heavy", "visual", "DisjointWrites"),
  "Reviewer.visual": spec("Reviewer", "visual", "heavy", "inspector", "IndependentReview"),
  "Reviewer.code": spec("Reviewer", "code", "heavy", "reader", "IndependentReview"),
  "Reviewer.testing": spec("Reviewer", "testing", "heavy", "reader", "IndependentReview"),
  "Reviewer.audit": spec("Reviewer", "audit", "default", "reader", "IndependentReview"),
  "Reviewer.security": spec("Reviewer", "security", "heavy", "reader", "IndependentReview"),
  "Reviewer.artifact": spec("Reviewer", "artifact", "heavy", "reader", "IndependentReview"),
}

/** The route of a specialist. */
export const routeFor = (roleTask: RoleTask): Route => {
  const own = SPECS[roleTask]
  return {
    roleTask,
    agent: `${own.role}-${own.task}`.toLowerCase(),
    baseAgent: `${own.tier}-${own.agentKind}`,
    mutability: EDITING.has(own.agentKind) ? "ScopedWrite" : "ReadOnly",
    model: TIER_MODELS[own.tier],
    effort: TIER_EFFORTS[own.tier],
    ...own,
  }
}

/**
 * The end of the agent name of a specialist launched for an Assignment that carries the screen
 * capability on a machine with a graphical session: `default-writer-screen`. The Pi package ships
 * one such agent file for each base agent, with the screen tools added to its own, since a launcher
 * can grant tools only through the agent file.
 */
export const SCREEN_AGENT_SUFFIX = "-screen"

/**
 * The end of the agent name of a screen specialist on a headless machine (a cloud session, CI, no
 * display): `default-writer-headless-screen`. Its file lists the headless browser's tools and no
 * computer-use or browse tools, since the machine has no desktop to drive. It also ends in
 * {@link SCREEN_AGENT_SUFFIX}.
 */
export const HEADLESS_SCREEN_AGENT_SUFFIX = `-headless${SCREEN_AGENT_SUFFIX}`

/**
 * The form of the machine a screen specialist runs on, which picks the agent file it is launched
 * as: on a `system` that gives agents a screen of their own it is the headless one, which has none
 * of the tools for the person's desktop and names the system's screen.
 */
export type ScreenForm = "headless" | "normal" | "system"

/** A screen the system gives agents. */
export type SystemScreen =
  | {
      /** The tools of an MCP server in the settings of these agents. */
      readonly kind: "server"
      readonly name: string
      readonly command: string
      readonly args: ReadonlyArray<string>
      readonly agents: ReadonlyArray<string>
    }
  | {
      /** Commands in a shell. */
      readonly kind: "command"
      readonly command: string
    }

/** An agent name as a screen Assignment launches it, in the form of the machine. */
export const screenAgent = (name: string, form: ScreenForm): string =>
  `${name}${form === "normal" ? SCREEN_AGENT_SUFFIX : HEADLESS_SCREEN_AGENT_SUFFIX}`

/** The names `name` may be launched under: itself, or both screen forms of it. */
const formsOf = (name: string, screen: boolean | undefined): ReadonlyArray<string> =>
  screen === true ? [screenAgent(name, "normal"), screenAgent(name, "headless")] : [name]

/**
 * The agent name a role is launched as: its base agent ({@link Route.baseAgent}), or with the
 * suffix of the machine's `form` ({@link screenAgent}, `normal` by default) for an Assignment that
 * carries the screen capability.
 */
export const agentFor = (
  route: Route,
  screen: boolean | undefined,
  form: ScreenForm = "normal",
): string => (screen === true ? screenAgent(route.baseAgent, form) : route.baseAgent)

/**
 * Every agent an Assignment may be launched as: each base agent of the route's kind, in both screen
 * forms with the screen capability (the Pi package's, since only Pi has it). The root picks the
 * tier per launch, so the route's own tier ({@link Route.baseAgent}) is a recommendation and a
 * launch on another tier of the same kind is valid; a launch of another kind is not, since the kind
 * fixes the tools (a reader cannot edit files, a writer and a visual agent can, an inspector can
 * neither edit files nor run commands, and a read-only visual role is offered the inspectors
 * only).
 */
export const agentsFor = (route: Route, screen: boolean | undefined): ReadonlyArray<string> =>
  BASE_AGENTS.filter(({ kind }) => kind === route.agentKind).flatMap(({ name }) =>
    formsOf(name, screen),
  )

/**
 * Whether a launch under `agent` ran the route: one of {@link agentsFor}, or the name the role's own
 * agent, or a base agent of its kind, had in an earlier version, which a launch from it is still
 * recorded under.
 */
export const isAgentFor = (route: Route, screen: boolean | undefined, agent: string): boolean =>
  agentsFor(route, screen).includes(agent) ||
  formsOf(route.agent, screen).includes(agent) ||
  Object.entries(RENAMED_AGENTS).some(
    ([old, now]) => now.endsWith(`-${route.agentKind}`) && formsOf(old, screen).includes(agent),
  )

/** Whether an agent name is a headless screen specialist's ({@link HEADLESS_SCREEN_AGENT_SUFFIX}). */
export const isHeadlessScreenAgent = (agent: string | undefined): boolean =>
  agent?.endsWith(HEADLESS_SCREEN_AGENT_SUFFIX) === true

/** The 18 routes, in the order of {@link RoleTask}. */
export const ROUTES: ReadonlyArray<Route> = RoleTask.literals.map(routeFor)

/**
 * The base agents that had another name up to 0.6.17, when there was a third tier. The name of a
 * `default` reader or writer stayed and stands for the cheaper model now.
 */
const RENAMED_AGENTS = {
  "light-reader": "default-reader",
  "light-writer": "default-writer",
  "default-visual": "heavy-visual",
  "default-inspector": "heavy-inspector",
} as const

/**
 * The base agent that replaced each agent of an earlier version: `heavy-writer` for
 * `worker-implementation`, `default-reader` for `light-reader`. No host ships an agent under these
 * names, so a record, a workflow or a resumed session that holds one is read as the base agent that
 * does its work now.
 */
export const BASE_AGENT_ALIASES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(ROUTES.map((route) => [route.agent, route.baseAgent])),
  ...RENAMED_AGENTS,
}

/**
 * The work each tier of each kind fits, for the description the root reads to pick a base agent. It
 * names only work its kind can do: a reader's description lists no edit.
 */
const FITS: Readonly<Record<AgentKind, Partial<Record<Tier, string>>>> = {
  reader: {
    default:
      "Use for reading whose result is easy to check: finding or mapping code, a documentation lookup, research whose sources can be opened, a validation run, a check against stated requirements.",
    heavy:
      "Use for reading that needs judgment: tracing code, a review of code, tests, security or an artifact.",
  },
  writer: {
    default:
      "Use for settled work whose result is easy to check: code or an edit the brief leaves nothing to decide in, a gate run, a build or an operational task.",
    heavy:
      "Use for work that needs judgment: implementation with something left to decide, integration, debugging, a design with trade-offs.",
  },
  visual: {
    heavy:
      "Use for visual work: building or reshaping an interface and checking its render as you go.",
  },
  inspector: {
    heavy:
      "Use for visual review: judging a render against the request's visual and interaction criteria, with no change to the files.",
  },
}

/** The work a base agent fits, which opens the description of its agent file on every host. */
export const agentPurpose = ({ kind, tier }: BaseAgent): string => FITS[kind][tier] ?? ""

/** True when Assignments of the route may change files, so they own paths. */
export const isWriter = (roleTask: RoleTask): boolean => EDITING.has(SPECS[roleTask].agentKind)

/** True when the route reviews work, so it must be independent from that work. */
export const isReviewer = (roleTask: RoleTask): boolean => SPECS[roleTask].role === "Reviewer"
