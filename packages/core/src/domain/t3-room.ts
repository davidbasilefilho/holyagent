import { type PiProvider, PROVIDER_ROUTES } from "../config/schema.ts"
import { DOMAIN_ORDER, ROLE_DOMAIN } from "../pi/domains.ts"
import { PROVIDERS } from "../pi/provider.ts"
import type { AgentHost } from "./host.ts"
import { type RoleTask, routeFor, type Tier } from "./route.ts"
import { T3_DRIVERS, T3_MODELS, type T3Target } from "./t3.ts"

/** One limit of a plan, as T3 Code last read it from the provider. */
export interface T3Window {
  readonly label: string
  readonly usedPercent: number
  readonly resetsAt?: string
  /** The models the limit is for; absent when it is for all of them. */
  readonly modelIds?: ReadonlyArray<string>
  /** The same by provider, for an agent that runs several (Pi). */
  readonly providerIds?: ReadonlyArray<string>
}

/** A provider that is on in T3 Code. */
export interface T3Provider {
  /** The id of the account or setup, which is the driver's own for the first one. */
  readonly instanceId: string
  readonly driver: string
  readonly limits?: { readonly checkedAt: string; readonly windows: ReadonlyArray<T3Window> }
}

/** How much of a specialist's work a provider can take with what is left of its plan. */
type Use = "any" | "small" | "none"

/** A place a specialist of one role can run in T3 Code. */
export interface T3Place {
  /** What `--provider` calls it: `claude`, `agy`, `pi/zai`, or the id of another account. */
  readonly name: string
  /** The host whose words and agent names it uses. */
  readonly host: AgentHost
  readonly driver: string
  /** What the `target` of the launch adds to the model and effort the host's own tier gives. */
  readonly target: T3Target
  /** The percentage left of its tightest limit; absent when that is not known. */
  readonly left?: number
  readonly limits: ReadonlyArray<{
    readonly label: string
    readonly left: number
    readonly resetsAt?: string
  }>
  readonly use: Use
  /** Its place in the order of who does this kind of work best; the last for one with no evidence. */
  readonly rank: number
}

/** T3 Code reads a plan again within minutes while it is used, so an older reading says nothing. */
const FRESH_MS = 60 * 60 * 1000

/** Under this much left a provider gets small pieces only, and under the second none. */
const NEAR = 20
const SPENT = 5

/** The words of a label that names a period, not the models the limit is for. */
const PERIOD =
  /^(?:session|hours?|hourly|days?|daily|weeks?|weekly|months?|monthly|plan|usage|limit|quota|h|d)$/

/**
 * Whether a limit counts for `model`: by the ids it lists, else by its label, since some providers
 * name the models only there ("Claude and GPT weekly").
 */
const counts = (window: T3Window, model: string | undefined): boolean => {
  const slug = model?.toLowerCase() ?? ""
  if (window.modelIds !== undefined) return window.modelIds.includes(model ?? "")
  if (window.providerIds !== undefined)
    return window.providerIds.includes(slug.split("/", 1)[0] ?? "")
  const named = (window.label.toLowerCase().match(/[a-z]+/g) ?? []).filter(
    (word) => !PERIOD.test(word),
  )
  return named.length === 0 || named.some((word) => slug.includes(word))
}

/** What is left for `model` in a provider's plan; `left` is absent when the reading is old. */
const roomOf = (
  { limits }: T3Provider,
  model: string | undefined,
  now: Date,
): Pick<T3Place, "left" | "limits" | "use"> => {
  const age = limits === undefined ? NaN : now.getTime() - Date.parse(limits.checkedAt)
  const current =
    limits === undefined || !(age < FRESH_MS)
      ? []
      : limits.windows
          .filter((window) => counts(window, model))
          // A limit that has started again since the reading says nothing about what is used now.
          .filter(({ resetsAt }) => resetsAt === undefined || Date.parse(resetsAt) > now.getTime())
          .map(({ label, usedPercent, resetsAt }) => ({
            label,
            left: Math.max(0, Math.round(100 - usedPercent)),
            ...(resetsAt === undefined ? {} : { resetsAt }),
          }))
  if (current.length === 0) return { limits: [], use: "any" }
  const left = Math.min(...current.map((window) => window.left))
  return { left, limits: current, use: left >= NEAR ? "any" : left >= SPENT ? "small" : "none" }
}

/** The host whose integration runs on each driver; another driver has none. */
const hostOf = (driver: string) =>
  (Object.keys(T3_DRIVERS) as Array<keyof typeof T3_DRIVERS>).find(
    (host) => T3_DRIVERS[host] === driver,
  )

/**
 * Who does a kind of work best, first to last: the order the Pi routing keeps
 * ({@link DOMAIN_ORDER}), after Claude, whose models lead the Coding Agent Index at every effort a
 * tier uses (docs/reference/routing-evidence.md).
 */
const rankOf = (role: RoleTask, key: string): number => {
  const order = ["claude", ...DOMAIN_ORDER[ROLE_DOMAIN[role]].map(({ provider }) => provider)]
  const place = order.indexOf(key)
  return place === -1 ? order.length : place
}

/**
 * Every place a specialist of `role` can run on the providers that are on, with what is left there.
 * Pi has one for each model provider that serves the role with one of `piModels`, the
 * `provider/model` ids it is signed in to; a driver HolyAgent does not know runs on its own default
 * model.
 */
export const t3Places = (
  providers: ReadonlyArray<T3Provider>,
  role: RoleTask,
  piModels: ReadonlyArray<string>,
  now: Date,
): ReadonlyArray<T3Place> => {
  const tier: Tier = routeFor(role).tier
  return providers.flatMap((provider): ReadonlyArray<T3Place> => {
    const { driver, instanceId } = provider
    const several = providers.filter((other) => other.driver === driver).length > 1
    const account = several ? { providerInstanceId: instanceId } : {}
    const known = hostOf(driver)
    const name = instanceId === driver ? (known ?? driver) : instanceId
    if (driver === "pi")
      return (Object.keys(PROVIDERS) as Array<PiProvider>).flatMap((id) => {
        const route = PROVIDER_ROUTES[id][role]
        const model = `${PROVIDERS[id].id}/${route.model}`
        return piModels.includes(model)
          ? [
              {
                name: `${name}/${PROVIDERS[id].id}`,
                host: "pi",
                driver,
                target: {
                  driverKind: driver,
                  ...account,
                  model,
                  options: { thinking: route.thinking },
                },
                rank: rankOf(role, id),
                ...roomOf(provider, model, now),
              },
            ]
          : []
      })
    const model = known === "claude" || known === "agy" ? T3_MODELS[known][tier] : undefined
    return [
      {
        name,
        host: known ?? "pi",
        driver,
        target: known === undefined ? { driverKind: driver, ...account } : account,
        rank: rankOf(role, known === "codex" ? "openai-codex" : (known ?? "")),
        ...roomOf(provider, model, now),
      },
    ]
  })
}

/**
 * The place to run a specialist of `role`, with the reason; undefined when none has room. Light
 * work goes where the most is left, and work that needs judgment to who does it best with room for
 * it. An unknown room comes after a known one and before a provider that is near its limit, because
 * T3 Code may not be signed in there; `own`, the driver of the session, is known to be.
 */
export const recommendedPlace = (
  places: ReadonlyArray<T3Place>,
  role: RoleTask,
  own: string,
): { readonly place: T3Place; readonly reason: string } | undefined => {
  const light = routeFor(role).tier === "light"
  const room = ({ left }: T3Place) => left ?? NEAR - 1
  const unsure = ({ left, driver }: T3Place) => Number(left === undefined && driver !== own)
  const [place] = places
    .filter(({ use }) => use === "any" || (light && use === "small"))
    .toSorted(
      (a, b) =>
        (light ? 0 : unsure(a) - unsure(b) || a.rank - b.rank) ||
        room(b) - room(a) ||
        a.rank - b.rank,
    )
  return place === undefined
    ? undefined
    : {
        place,
        reason: light
          ? "small work goes where the most is left"
          : "this work goes to who does it best among those with room",
      }
}
