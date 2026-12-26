import type { Config, ConfigFile, PiProvider } from "../config/schema.ts"
import type { AgentHost } from "../domain/host.ts"
import { type RoleTask, routeFor } from "../domain/route.ts"
import { REVIEWS, ROLE_DOMAIN, providersFor } from "../pi/domains.ts"
import {
  enabledPiProviders,
  enabledProviderRoute,
  type ModelRoute,
  PROVIDERS,
  routeModel,
  subagentModel,
} from "../pi/provider.ts"
import type { RouteBinding } from "../state/affinity.ts"
import type { ProviderCooldown } from "../state/cooldowns.ts"
import type { ProviderQuota } from "../state/quota.ts"
import { AA_PI_COMPARISON, type Candidate, selectRoute } from "./evidence.ts"

/** One route a launch can use, in the terms the `Agent` call takes. */
export interface RouteOption {
  /** The provider id in Pi's catalog. */
  readonly provider: string
  /** `<provider>/<id>`, which the `Agent` call's `model` takes exactly. */
  readonly model: string
  /** The reasoning level of the call's `thinking`. */
  readonly effort: string
}

/** A provider the selection passed over, and why. */
export interface SkippedProvider {
  /** The provider id in Pi's catalog. */
  readonly provider: string
  /** Why it was not chosen: a cooldown after a provider error, or a model the catalog lacks. */
  readonly reason: string
}

/**
 * What happened to a thread's earlier route: kept, or left for a reason. `from` is the route the
 * thread ran on, so a move names both ends with the other fields of the selection.
 */
export interface ThreadOutcome {
  readonly state: "kept" | "moved"
  readonly from: RouteBinding
  /** Why the thread left `from`: ineligible, unavailable or exhausted, with the detail. */
  readonly reason?: string
}

/** The role launch selected from declared configuration and its evidence diagnostics. */
export interface RoutingSelection {
  readonly provider: string
  readonly model: string
  readonly effort: string
  readonly profile: "normal" | "fast"
  readonly kind: "ranked" | "unscored-policy"
  readonly score?: number
  readonly coverage: "complete" | "pending"
  readonly evidenceRevision?: string
  readonly plan?: string
  readonly monthlyUsd?: number
  readonly taskCostUsd?: number
  readonly measuredAt?: string
  readonly reason: string
  /**
   * The other eligible routes in the order to try them: the next one is the launch when the
   * selected route's provider fails after the dispatch (the cooldown the failure leaves makes the
   * next dispatch choose it) or its model is missing from the catalog the launch gate reads.
   */
  readonly fallbacks: ReadonlyArray<RouteOption>
  /** The providers passed over, each with its reason, so the output shows why a route is missing. */
  readonly skipped: ReadonlyArray<SkippedProvider>
  /** The thread's earlier route and whether this selection kept it; absent for a first run. */
  readonly thread?: ThreadOutcome
  /** The call must not be launched if the explicit route conflicts with a screen policy. */
  readonly error?: string
}

/** The authenticated model catalog supplied by Pi, never by tool arguments. */
export type PiRoutingAvailability = ReadonlyArray<{
  readonly provider: string
  readonly id: string
}>

/** What the selection knows beyond the config: providers that failed recently. */
export interface SelectionOptions {
  /** Providers cooling down after a 401, 429 or usage-limit error; see `activeCooldowns`. */
  readonly cooldowns?: ReadonlyArray<ProviderCooldown>
  /**
   * When each provider's quota window resets, from the rate-limit headers of its own responses (see
   * `activeQuotas`). Between providers that serve a role with the same model at the same thinking
   * level, the one that resets soonest goes first, and the existing order holds for any that has no
   * known reset.
   */
  readonly quotas?: ReadonlyArray<ProviderQuota>
  /**
   * The route this thread (an Assignment) ran on last. While that provider stays eligible and
   * available the selection keeps it, because its model's prompt cache is warm there; it moves only
   * when the provider is ineligible, unavailable or exhausted, and the selection says why.
   */
  readonly affinity?: RouteBinding
}

/** What serves a role the same way on two providers: one model at one thinking level. */
const serviceKey = (route: { model: string; thinking: string }) =>
  `${route.model.toLowerCase()}@${route.thinking}`

/**
 * Puts the providers that serve a role equally (see {@link serviceKey}) in the order of their quota
 * resets, soonest first. Within each such group the members with a known reset take the group's
 * places in reset order and the others keep theirs, and a group with fewer than two known resets is
 * left alone, so the existing order holds wherever no reset is known. Other routes never move: the
 * order between different models is the domain's.
 */
const reorderByReset = <T extends { provider: string; model: string; thinking: string }>(
  routes: ReadonlyArray<T>,
  resetOf: (route: T) => number | undefined,
): { readonly routes: ReadonlyArray<T>; readonly notes: ReadonlyArray<string> } => {
  const placed = [...routes]
  const notes: Array<string> = []
  const groups = Map.groupBy(
    routes.map((route, index) => ({ route, index })),
    ({ route }) => serviceKey(route),
  )
  for (const members of groups.values()) {
    const known = members.filter(({ route }) => resetOf(route) !== undefined)
    if (known.length < 2) continue
    const soonest = known.toSorted((a, b) => (resetOf(a.route) ?? 0) - (resetOf(b.route) ?? 0))
    if (soonest.every(({ index }, position) => index === known[position]?.index)) continue
    known.forEach(({ index }, position) => {
      const next = soonest[position]
      if (next !== undefined) placed[index] = next.route
    })
    const first = soonest[0]?.route
    notes.push(
      `${first?.model} at ${first?.thinking} is served by ${soonest
        .map(
          ({ route }) =>
            `${route.provider} (quota resets ${new Date(resetOf(route) ?? 0).toISOString()})`,
        )
        .join(", ")}; the soonest reset goes first.`,
    )
  }
  return { routes: placed, notes }
}

/** Explicit provider enablement takes the exact-launch path even without a selected cost profile. */
export const piRoutingProfile = (pi: Pick<Config["pi"], "providers" | "profile">) =>
  pi.profile ?? (pi.providers === undefined ? undefined : "normal")

/** Select a role's configured evidence winner, or the existing explicitly unscored policy. */
export const selectConfiguredRoute = (
  config: Config,
  written: ConfigFile,
  host: Exclude<AgentHost, "agy">,
  role: RoleTask,
  screen: boolean,
  profile: "normal" | "fast",
  now: string,
  available?: PiRoutingAvailability,
  options: SelectionOptions = {},
): RoutingSelection => {
  const settings = config.routing
  const overrideOf = (target: RoleTask) =>
    host === "pi" ? written.pi?.routes?.[target] : undefined
  const override = overrideOf(role)
  const explicit = host === "pi" && config.pi.providers !== undefined
  const enabled = enabledPiProviders(config)
  const mixed = explicit && enabled.length > 1
  const hasModel = (provider: string, id: string) =>
    available?.some((entry) => entry.provider === provider && entry.id === id)
  const catalogRead = available !== undefined
  const missingFromCatalog = (route: ReturnType<typeof routeModel>) =>
    catalogRead && !hasModel(route.provider, route.model)
  const cooldownOf = (route: ReturnType<typeof routeModel>) =>
    options.cooldowns?.find((entry) => entry.provider === route.provider)
  const nowMs = Date.parse(now)
  // The reset of a provider's quota window, while it is still ahead.
  const resetOf = (route: Pick<ModelRoute, "provider">) => {
    const reset = Date.parse(
      options.quotas?.find((entry) => entry.provider === route.provider)?.resetAt ?? "",
    )
    return Number.isFinite(reset) && reset > nowMs ? reset : undefined
  }
  const excludedByDeclaration = (target: RoleTask, route: ReturnType<typeof routeModel>) =>
    settings?.candidates.some(
      (candidate) =>
        candidate.availability === "no" &&
        candidate.harness === host &&
        candidate.role === target &&
        candidate.tier === profile &&
        candidate.provider !== "anthropic" &&
        PROVIDERS[candidate.provider].id === route.provider &&
        candidate.model === route.model &&
        candidate.effort === route.thinking,
    ) ?? false
  // The routes a role can launch on, in the order of its domain (domains.ts) with providers that
  // failed recently last: the failover chain. `screened` is whether the role runs a screen Assignment.
  const routesOf = (target: RoleTask, screened: boolean) => {
    const targetOverride = overrideOf(target)
    const screenCompatible = (route: ReturnType<typeof routeModel>) =>
      !screened ||
      ((targetOverride?.model === undefined || targetOverride.model === route.model) &&
        (targetOverride?.thinking === undefined || targetOverride.thinking === route.thinking))
    const entries = !explicit
      ? host === "pi"
        ? [
            {
              provider: config.pi.provider,
              route: routeModel(config, target, { screen: screened }),
            },
          ]
        : []
      : providersFor(ROLE_DOMAIN[target], enabled)
          .filter(
            (provider) =>
              targetOverride?.provider === undefined || targetOverride.provider === provider,
          )
          .map((provider) => ({
            provider,
            route: enabledProviderRoute(target, provider, targetOverride, screened, profile),
          }))
    const usable = entries.filter(
      ({ route }) =>
        screenCompatible(route) &&
        (!explicit || !excludedByDeclaration(target, route)) &&
        !missingFromCatalog(route),
    )
    // Providers that failed recently go last, not out: when every eligible provider is cooling down
    // the dispatch still names one (the first in order) instead of aborting. Among the others, a
    // provider that serves the role like another one goes first when its quota resets sooner.
    const live = usable.filter(({ route }) => cooldownOf(route) === undefined)
    const byReset = reorderByReset(
      live.map(({ route }) => route),
      resetOf,
    )
    return {
      pool: entries.map(({ route }) => route),
      screenCompatible,
      eligible: usable.map(({ route }) => route),
      ordered: [
        ...byReset.routes,
        ...usable.filter(({ route }) => cooldownOf(route) !== undefined).map(({ route }) => route),
      ],
      resetNotes: byReset.notes,
    }
  }
  const { pool, screenCompatible, eligible, ordered: byDomain, resetNotes } = routesOf(role, screen)
  const asOption = (route: ReturnType<typeof routeModel>): RouteOption => ({
    provider: route.provider,
    model: subagentModel(route),
    effort: route.thinking,
  })
  const skipped: ReadonlyArray<SkippedProvider> = pool.flatMap((route) => {
    const cooling = cooldownOf(route)
    return missingFromCatalog(route)
      ? [
          {
            provider: route.provider,
            reason: `${route.model} is not in the authenticated Pi model catalog`,
          },
        ]
      : cooling === undefined || !eligible.includes(route)
        ? []
        : [
            {
              provider: route.provider,
              reason: `cooling down until ${cooling.until}: ${cooling.reason}`,
            },
          ]
  })
  const catalogNote =
    mixed && !catalogRead
      ? "The Pi model catalog could not be read; providers follow their order and the launch gate checks availability."
      : undefined
  // A reviewer takes the next provider of its order when the first is the provider of a writer
  // whose work it judges, so no writer shares a provider with its reviewer while another provider
  // is eligible. The rule orders the unscored policy; the evidence-ranked path does not apply it.
  const writerProviders = new Set(
    (REVIEWS[role] ?? []).flatMap((writer) => {
      const first = routesOf(writer, false).ordered[0]
      return first === undefined ? [] : [first.provider]
    }),
  )
  // The models the declarations give a provider for this role: on the ranked path a thread runs on
  // one of them, which may differ from the model of the provider's table row.
  const declaredModels = (provider: string) =>
    settings?.candidates.filter(
      (candidate) =>
        candidate.role === role &&
        candidate.harness === host &&
        candidate.tier === profile &&
        candidate.provider !== "anthropic" &&
        PROVIDERS[candidate.provider].id === provider,
    ) ?? []
  // The thread's earlier route and the order of the routes for it, for the unscored policy
  // (`ranked` false: the writer relation applies, and the route is the provider's table row) or the
  // evidence-ranked path (`ranked` true: no writer relation, and the route may be a declared
  // candidate's model). The reason and the thread outcome follow the path that chose the route.
  const planFor = (ranked: boolean) => {
    const apart =
      !ranked && explicit && byDomain.length > 1 && writerProviders.has(byDomain[0]?.provider ?? "")
        ? byDomain.find(
            (route) => !writerProviders.has(route.provider) && cooldownOf(route) === undefined,
          )
        : undefined
    // Why the thread's earlier route cannot be kept, if it cannot: the provider is no longer
    // eligible for the role, unavailable (credentials, or no model in the catalog) or exhausted (a
    // limit hit).
    const leaveReason = (binding: RouteBinding): string | undefined => {
      const row = pool.find((entry) => entry.provider === binding.provider)
      if (row === undefined)
        return `ineligible: ${binding.provider} is no longer among the providers this role may use`
      const route =
        ranked &&
        row.model !== binding.model &&
        declaredModels(binding.provider).some((candidate) => candidate.model === binding.model)
          ? { ...row, model: binding.model }
          : row
      if (route.model !== binding.model)
        return `ineligible: the route of ${binding.provider} for this role now uses ${route.model}, not ${binding.model}`
      if (!screenCompatible(route))
        return `ineligible: ${binding.provider} conflicts with the screen model or minimum thinking`
      if (explicit && excludedByDeclaration(role, route))
        return `ineligible: ${binding.provider} is excluded by the routing declarations`
      if (missingFromCatalog(route))
        return `unavailable: ${route.model} is not in the authenticated Pi model catalog`
      const cooling = cooldownOf(route)
      if (cooling !== undefined)
        return `${cooling.status === 401 ? "unavailable" : "exhausted"}: cooling down until ${cooling.until}: ${cooling.reason}`
      // The independence rule outranks the warm cache: a reviewer does not stay on its writer's provider.
      return !ranked &&
        explicit &&
        writerProviders.has(route.provider) &&
        byDomain.some(
          (other) =>
            other.provider !== route.provider &&
            !writerProviders.has(other.provider) &&
            cooldownOf(other) === undefined,
        )
        ? `ineligible: ${binding.provider} runs the writer this role reviews while another provider is eligible`
        : undefined
    }
    // Affinity matters between providers only, so it applies to mixed routing.
    const previous = mixed ? options.affinity : undefined
    const left = previous === undefined ? undefined : leaveReason(previous)
    const kept =
      previous === undefined || left !== undefined
        ? undefined
        : byDomain.find((route) => route.provider === previous.provider)
    const thread: ThreadOutcome | undefined =
      previous === undefined
        ? undefined
        : left === undefined
          ? { state: "kept", from: previous }
          : { state: "moved", from: previous, reason: left }
    const withApart =
      apart === undefined ? byDomain : [apart, ...byDomain.filter((route) => route !== apart)]
    const ordered =
      kept === undefined ? withApart : [kept, ...withApart.filter((route) => route !== kept)]
    const base = ordered[0]
    const domainNote = mixed
      ? `Provider order for ${ROLE_DOMAIN[role]} work${
          apart === undefined || kept !== undefined
            ? ""
            : `; ${apart.provider} rather than ${byDomain[0]?.provider}, which runs the writer this role reviews`
        }.`
      : undefined
    const threadNote =
      thread === undefined
        ? undefined
        : thread.state === "kept"
          ? `Kept ${thread.from.provider}, where this Assignment ran before, so its prompt cache stays warm.`
          : `Moved from ${thread.from.provider} (${thread.from.model}): ${thread.reason}.`
    const failoverNote = (chosen: string | undefined) =>
      [
        domainNote,
        threadNote,
        ...resetNotes,
        ordered.some((route) => route.provider !== chosen)
          ? `Fallbacks in order: ${ordered
              .filter((route) => route.provider !== chosen)
              .map((route) => route.provider)
              .join(", ")}.`
          : undefined,
        skipped.length === 0
          ? undefined
          : `Skipped: ${skipped.map((entry) => `${entry.provider} (${entry.reason})`).join("; ")}.`,
        catalogNote,
      ]
        .filter((note) => note !== undefined)
        .join(" ")
    const withNotes = (reason: string, chosen: string | undefined = base?.provider) => {
      const notes = failoverNote(chosen)
      return notes === "" ? reason : `${reason} ${notes}`
    }
    return { previous, kept, thread, ordered, base, withNotes }
  }
  const { thread, ordered, base, withNotes } = planFor(false)
  const fallback = {
    provider: base?.provider ?? (host === "pi" ? "" : "anthropic"),
    model: base === undefined ? (host === "pi" ? "" : routeFor(role).model) : subagentModel(base),
    effort: base?.thinking ?? (host === "pi" ? "" : routeFor(role).effort),
  }
  const fallbackError =
    host !== "pi" || base !== undefined
      ? undefined
      : override?.provider !== undefined && !enabled.includes(override.provider)
        ? "The explicit Pi route uses a disabled provider; enable it or change the route."
        : pool.length > 0 && pool.every((route) => !screenCompatible(route))
          ? "The explicit Pi route conflicts with the screen model or minimum thinking; choose a screen-compatible route."
          : `No enabled Pi provider has the exact role model available with configured authentication. Check the route and sign in through Pi.${skipped.length === 0 ? "" : ` Skipped: ${skipped.map((entry) => `${entry.provider} (${entry.reason})`).join("; ")}.`}`
  const policy = (reason: string): RoutingSelection => ({
    ...fallback,
    profile,
    kind: "unscored-policy",
    coverage: "pending",
    ...(config.routing === undefined ? {} : { evidenceRevision: config.routing.evidence.revision }),
    reason: withNotes(reason),
    fallbacks: ordered.slice(1).map(asOption),
    skipped,
    ...(thread === undefined ? {} : { thread }),
    ...(fallbackError === undefined ? {} : { error: fallbackError }),
  })
  // Evidence cannot establish that a model is available, so while the catalog is unreadable the
  // deterministic route stands (the launch gate checks it against the catalog it reads).
  if (mixed && !catalogRead && override?.provider === undefined)
    return policy("Benchmark evidence cannot establish current Pi model availability.")
  // The evidence picks the route from here on: its plan has no writer relation.
  const rankedPlan = planFor(true)
  const benchmarks =
    settings?.benchmarks.filter((item) => item.role === role && item.harness === host) ?? []
  const declared = benchmarks[0]
  const benchmark = mixed
    ? {
        ...AA_PI_COMPARISON,
        requiredCapabilities: benchmarks.length === 1 ? (declared?.requiredCapabilities ?? []) : [],
      }
    : declared
  const evidenceName = mixed ? "Artificial Analysis Pi Index" : "subscription"
  if (settings === undefined)
    return policy(`No ${evidenceName} evidence configured; routing policy is unscored.`)
  if (
    (!mixed && benchmarks.length !== 1) ||
    benchmark === undefined ||
    !benchmark.benchmark ||
    !benchmark.benchmarkVersion ||
    !benchmark.benchmarkHarness ||
    !benchmark.qualityUnit
  )
    return policy("No unique comparable role benchmark; routing policy is unscored.")
  const configuredProviders = new Set(enabled)
  const candidates: Candidate[] = settings.candidates
    .filter(
      (candidate) =>
        candidate.role === role && candidate.harness === host && candidate.tier === profile,
    )
    .map((candidate) => {
      const compatibleProvider =
        host === "pi"
          ? candidate.provider !== "anthropic" && configuredProviders.has(candidate.provider)
          : candidate.provider === "anthropic" &&
            ["sonnet", "opus", "haiku", "fable"].includes(candidate.model)
      const compatibleEffort =
        host === "pi"
          ? !(
              candidate.model === "gpt-6.1-terra" &&
              !["low", "medium", "high", "xhigh"].includes(candidate.effort)
            ) && !(screen && ["off", "minimal", "low"].includes(candidate.effort))
          : ["low", "medium", "high", "xhigh"].includes(candidate.effort)
      const compatibleOverride =
        override === undefined ||
        ((override.provider === undefined || override.provider === candidate.provider) &&
          (override.model === undefined || override.model === candidate.model) &&
          (override.thinking === undefined || override.thinking === candidate.effort))
      const route =
        host === "pi" && compatibleProvider && candidate.provider !== "anthropic"
          ? enabledProviderRoute(
              role,
              candidate.provider,
              { model: candidate.model, thinking: candidate.effort },
              screen,
            )
          : undefined
      const compatibleScreen =
        !explicit ||
        route === undefined ||
        (route.model === candidate.model && route.thinking === candidate.effort)
      // A thread that keeps its route competes with that route alone.
      const onKeptRoute =
        rankedPlan.kept === undefined ||
        (route !== undefined &&
          route.provider === rankedPlan.kept.provider &&
          route.model === rankedPlan.previous?.model)
      return {
        ...candidate,
        availability:
          route !== undefined &&
          (hasModel(route.provider, candidate.model) === false || cooldownOf(route) !== undefined)
            ? "no"
            : candidate.availability,
        requiredCapabilities: [...candidate.requiredCapabilities, "configured-route"],
        capabilities: {
          ...candidate.capabilities,
          "configured-route":
            compatibleProvider &&
            compatibleEffort &&
            compatibleOverride &&
            compatibleScreen &&
            onKeptRoute
              ? "yes"
              : "no",
        },
      }
    })
  const comparison = {
    ...(mixed ? { objective: "pi-index" as const } : {}),
    role,
    harness: host,
    tier: profile,
    benchmark: benchmark.benchmark,
    benchmarkVersion: benchmark.benchmarkVersion,
    benchmarkHarness: benchmark.benchmarkHarness,
    qualityUnit: benchmark.qualityUnit,
    now,
    maxAgeDays: settings.maxAgeDays,
    requiredCapabilities: [
      ...new Set(["tools", ...benchmark.requiredCapabilities, ...(screen ? ["vision"] : [])]),
    ],
  }
  // Fallback is reported separately below; it is not asserted to have the required capabilities.
  const decision = selectRoute(settings.evidence, candidates, comparison, {
    role,
    harness: host,
    provider: "",
    model: "",
    effort: "",
    plan: "",
    tier: profile,
    availability: "unknown",
    capabilities: {},
    requiredCapabilities: [],
    identityStable: false,
  })
  if (decision.kind !== "ranked") {
    const reasons = decision.diagnostics
      .flatMap((item) => item.reasons.map((reason) => `${item.candidate.model}:${reason}`))
      .slice(0, 3)
    return policy(
      `No eligible comparable ${evidenceName} evidence; routing policy is unscored${reasons.length === 0 ? "; no declared candidates" : `; ${reasons.join(", ")}`}.`,
    )
  }
  // Candidates that tie on the score and serve the role with the same model at the same thinking
  // level differ only in whose quota they spend: the one that resets soonest goes first.
  const tied = decision.diagnostics
    .filter(
      (item) =>
        item.eligibility === "eligible" &&
        item.score === decision.score &&
        item.candidate !== decision.candidate &&
        item.candidate.model.toLowerCase() === decision.candidate.model.toLowerCase() &&
        item.candidate.effort === decision.candidate.effort,
    )
    .map((item) => item.candidate)
  const viaProvider = (candidate: Candidate) => ({
    provider: PROVIDERS[candidate.provider as PiProvider].id,
    model: candidate.model,
    thinking: candidate.effort,
    candidate,
  })
  const tieBreak =
    host === "pi"
      ? reorderByReset([decision.candidate, ...tied].map(viaProvider), resetOf)
      : { routes: [], notes: [] }
  const selected = tieBreak.routes[0]?.candidate ?? decision.candidate
  const evidence = settings.evidence.rows.find(
    (row) =>
      (mixed ? row.costKind === "quality-only" : row.costKind !== "quality-only") &&
      row.role === role &&
      row.harness === host &&
      row.tier === profile &&
      row.provider === selected.provider &&
      row.model === selected.model &&
      row.effort === selected.effort &&
      row.plan === selected.plan &&
      row.benchmark === benchmark.benchmark &&
      row.benchmarkVersion === benchmark.benchmarkVersion &&
      row.benchmarkHarness === benchmark.benchmarkHarness &&
      row.qualityUnit === benchmark.qualityUnit,
  )
  const provider = host === "pi" ? PROVIDERS[selected.provider as PiProvider].id : "anthropic"
  return {
    provider,
    model: host === "pi" ? `${provider}/${selected.model}` : selected.model,
    effort: selected.effort,
    profile,
    kind: "ranked",
    score: decision.score,
    coverage: decision.optimization,
    evidenceRevision: settings.evidence.revision,
    plan: selected.plan,
    ...(evidence === undefined
      ? {}
      : {
          measuredAt: evidence.measuredAt,
          ...(evidence.costKind === "quality-only"
            ? {}
            : { monthlyUsd: evidence.monthlyUsd, taskCostUsd: evidence.taskCostUsd }),
        }),
    reason: [
      rankedPlan.withNotes(
        mixed
          ? `Exact ${evidenceName} v${benchmark.benchmarkVersion} quality; no comparable subscription cost.`
          : `Configured declarations; entitlement unknown; benchmark proxy ${benchmark.benchmarkHarness}.`,
        provider,
      ),
      ...(resetNotes.length === 0 ? tieBreak.notes : []),
    ].join(" "),
    fallbacks: rankedPlan.ordered.filter((route) => route.provider !== provider).map(asOption),
    skipped,
    ...(rankedPlan.thread === undefined ? {} : { thread: rankedPlan.thread }),
  }
}
