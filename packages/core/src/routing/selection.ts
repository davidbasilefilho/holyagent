import type { Config, ConfigFile, PiProvider } from "../config/schema.ts"
import type { AgentHost } from "../domain/host.ts"
import { type RoleTask, routeFor } from "../domain/route.ts"
import { REVIEWS, ROLE_DOMAIN, providersFor } from "../pi/domains.ts"
import {
  enabledPiProviders,
  enabledProviderRoute,
  PROVIDERS,
  routeModel,
  subagentModel,
} from "../pi/provider.ts"
import type { ProviderCooldown } from "../state/cooldowns.ts"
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
}

/** Explicit provider enablement takes the exact-launch path even without a selected cost profile. */
export const piRoutingProfile = (pi: Pick<Config["pi"], "providers" | "profile">) =>
  pi.profile ?? (pi.providers === undefined ? undefined : "normal")

/** Select a role's configured evidence winner, or the existing explicitly unscored policy. */
export const selectConfiguredRoute = (
  config: Config,
  written: ConfigFile,
  host: AgentHost,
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
    // the dispatch still names one (the first in order) instead of aborting.
    return {
      pool: entries.map(({ route }) => route),
      screenCompatible,
      eligible: usable.map(({ route }) => route),
      ordered: [
        ...usable.filter(({ route }) => cooldownOf(route) === undefined),
        ...usable.filter(({ route }) => cooldownOf(route) !== undefined),
      ].map(({ route }) => route),
    }
  }
  const { pool, screenCompatible, eligible, ordered: byDomain } = routesOf(role, screen)
  // A reviewer takes the next provider of its order when the first is the provider of a writer
  // whose work it judges, so no writer shares a provider with its reviewer while another provider
  // is eligible.
  const writerProviders = new Set(
    (REVIEWS[role] ?? []).flatMap((writer) => {
      const first = routesOf(writer, false).ordered[0]
      return first === undefined ? [] : [first.provider]
    }),
  )
  const apart =
    explicit && byDomain.length > 1 && writerProviders.has(byDomain[0]?.provider ?? "")
      ? byDomain.find(
          (route) => !writerProviders.has(route.provider) && cooldownOf(route) === undefined,
        )
      : undefined
  const ordered =
    apart === undefined ? byDomain : [apart, ...byDomain.filter((route) => route !== apart)]
  const base = ordered[0]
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
  const domainNote = mixed
    ? `Provider order for ${ROLE_DOMAIN[role]} work${
        apart === undefined
          ? ""
          : `; ${apart.provider} rather than ${byDomain[0]?.provider}, which runs the writer this role reviews`
      }.`
    : undefined
  const failoverNote = (chosen: string | undefined) =>
    [
      domainNote,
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
    ...(fallbackError === undefined ? {} : { error: fallbackError }),
  })
  // Evidence cannot establish that a model is available, so while the catalog is unreadable the
  // deterministic route stands (the launch gate checks it against the catalog it reads).
  if (mixed && !catalogRead && override?.provider === undefined)
    return policy("Benchmark evidence cannot establish current Pi model availability.")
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
          : ["medium", "high", "xhigh"].includes(candidate.effort)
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
            compatibleProvider && compatibleEffort && compatibleOverride && compatibleScreen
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
  const selected = decision.candidate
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
    reason: withNotes(
      mixed
        ? `Exact ${evidenceName} v${benchmark.benchmarkVersion} quality; no comparable subscription cost.`
        : `Configured declarations; entitlement unknown; benchmark proxy ${benchmark.benchmarkHarness}.`,
      provider,
    ),
    fallbacks: ordered.filter((route) => route.provider !== provider).map(asOption),
    skipped,
  }
}
