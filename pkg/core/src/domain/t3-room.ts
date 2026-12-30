import { type PiProvider, PROVIDER_ROUTES } from "../config/schema.ts"
import { DOMAIN_ORDER, ROLE_DOMAIN } from "../pi/domains.ts"
import { PROVIDERS } from "../pi/provider.ts"
import type { AgentHost } from "./host.ts"
import { type RoleTask, routeFor, type Tier } from "./route.ts"
import { T3_DRIVERS, T3_MODELS, T3_OTHER_MODELS, type T3Target } from "./t3.ts"

/** One limit of a plan, as T3 Code last read it from the provider. */
export interface T3Window {
  /** T3 Code's own name of the limit, which may name the models where the label does not. */
  readonly id?: string
  readonly label: string
  readonly usedPercent: number
  readonly resetsAt?: string
  /** The kind of limit window (`session`, `weekly`), when T3 Code reports it. */
  readonly kind?: string
  /** The length of the window in minutes, when T3 Code reports it. */
  readonly windowDurationMins?: number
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
  /**
   * The worst pace across limits with a known period and reset, as percentage points of the period
   * gone minus percentage used (positive is spare room, negative is ahead of pace).
   */
  readonly pace?: number
  /** Whether a limit of a day or less runs out before it resets, which stops work half done. */
  readonly cutsWork: boolean
  readonly limits: ReadonlyArray<{
    readonly label: string
    readonly left: number
    /** Percentage of the limit's period already elapsed; absent when period or reset is unknown. */
    readonly gone?: number
    readonly resetsAt?: string
  }>
  readonly use: Use
  /** The size of its plan beside the largest one, up to 1; 1 as well when it is not known. */
  readonly share: number
  /** Its place in the order of who does this kind of work best; the last for one with no evidence. */
  readonly rank: number
}

/** T3 Code reads a plan again within minutes while it is used, so an older reading says nothing. */
const FRESH_MS = 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** Under this much left a provider gets small pieces only, and under the second none. */
const NEAR = 20
const SPENT = 5

/**
 * The same two for a plan far smaller than the largest. One piece of work takes a larger part of a
 * small plan, so it needs more left to finish there, but a plan with most of its room still
 * serves.
 */
const NEAR_SMALL = 60
const SPENT_SMALL = 30

/** Under this pace (percent gone minus percent used), a plan is running out early. */
const AHEAD = -10

/** The words of a label that names a period, not the models the limit is for. */
const PERIOD =
  /^(?:session|hours?|hourly|days?|daily|weeks?|weekly|months?|monthly|plan|usage|limit|quota|h|d)$/

/** How long a limit's period lasts, from T3 Code's duration field or else its kind or label. */
const periodMs = ({ windowDurationMins, kind, label }: T3Window): number | undefined => {
  if (windowDurationMins !== undefined && windowDurationMins > 0) return windowDurationMins * 60_000
  const text = `${kind ?? ""} ${label}`.toLowerCase()
  if (/\b(?:session|5h)\b/.test(text)) return 5 * HOUR_MS
  if (/\b(?:week|weekly)\b/.test(text)) return 7 * DAY_MS
  if (/\b(?:day|daily)\b/.test(text)) return DAY_MS
  if (/\b(?:month|monthly)\b/.test(text)) return 30 * DAY_MS
  if (/\b(?:hour|hourly)\b/.test(text)) return HOUR_MS
  return undefined
}

/** The families of models a limit's id may name; any other word there says nothing of a model. */
const FAMILY = /^(?:claude|fable|gemini|glm|gpt|haiku|kimi|minimax|opus|sonnet)$/

/**
 * Whether a limit counts for `model`: by the ids it lists, else by its label, since some providers
 * name the models only there ("Claude and GPT weekly"), else by its own id ("gemini-weekly", whose
 * label is only "Weekly"). A provider may have a limit apart for any of its models.
 */
const counts = (window: T3Window, model: string | undefined): boolean => {
  const slug = model?.toLowerCase() ?? ""
  if (window.modelIds !== undefined) return window.modelIds.includes(model ?? "")
  if (window.providerIds !== undefined)
    return window.providerIds.includes(slug.split("/", 1)[0] ?? "")
  const words = (text = ""): ReadonlyArray<string> => text.toLowerCase().match(/[a-z]+/g) ?? []
  const labelled = words(window.label).filter((word) => !PERIOD.test(word))
  const named =
    labelled.length === 0 ? words(window.id).filter((word) => FAMILY.test(word)) : labelled
  return named.length === 0 || named.some((word) => slug.includes(word))
}

/** What is left and how fast it is used for `model`; `left` is absent when the reading is old. */
const roomOf = (
  { limits }: T3Provider,
  model: string | undefined,
  now: Date,
  share: number,
): Pick<T3Place, "left" | "pace" | "cutsWork" | "limits" | "use"> => {
  const age = limits === undefined ? NaN : now.getTime() - Date.parse(limits.checkedAt)
  const measured =
    limits === undefined || !(age < FRESH_MS)
      ? []
      : limits.windows
          .filter((window) => counts(window, model))
          // A limit that has started again since the reading says nothing about what is used now.
          .filter(({ resetsAt }) => resetsAt === undefined || Date.parse(resetsAt) > now.getTime())
          .map((window) => {
            const { label, usedPercent, resetsAt } = window
            const duration = periodMs(window)
            const timeLeft =
              resetsAt === undefined ? undefined : Date.parse(resetsAt) - now.getTime()
            const goneRaw =
              timeLeft === undefined || duration === undefined
                ? undefined
                : Math.min(100, Math.max(0, (1 - timeLeft / duration) * 100))
            const usedRaw = Math.min(100, Math.max(0, usedPercent))
            const paceRaw = goneRaw === undefined ? undefined : goneRaw - usedRaw
            return {
              label,
              left: Math.round(Math.max(0, 100 - usedPercent)) || 0,
              ...(goneRaw === undefined ? {} : { gone: Math.round(goneRaw) || 0 }),
              ...(resetsAt === undefined ? {} : { resetsAt }),
              paceRaw,
              short: duration !== undefined && duration <= DAY_MS,
            }
          })
  if (measured.length === 0) return { cutsWork: false, limits: [], use: "any" }
  const left = Math.min(...measured.map((window) => window.left))
  const paces = measured.flatMap(({ paceRaw }) => (paceRaw === undefined ? [] : [paceRaw]))
  const pace = paces.length === 0 ? undefined : Math.round(Math.min(...paces)) || 0
  const near = Math.min(NEAR_SMALL, NEAR / share)
  const spent = Math.min(SPENT_SMALL, SPENT / share)
  return {
    left,
    ...(pace === undefined ? {} : { pace }),
    cutsWork: measured.some(({ short, paceRaw }) => short && (paceRaw ?? 0) < AHEAD),
    limits: measured.map(({ paceRaw: _paceRaw, short: _short, ...limit }) => limit),
    use: left >= near ? "any" : left >= spent ? "small" : "none",
  }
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
 * model. `plans` holds what the user pays for each, by the name of the place.
 */
export const t3Places = (
  providers: ReadonlyArray<T3Provider>,
  role: RoleTask,
  piModels: ReadonlyArray<string>,
  now: Date,
  plans: Readonly<Record<string, number>>,
): ReadonlyArray<T3Place> => {
  const tier: Tier = routeFor(role).tier
  const largest = Math.max(...Object.values(plans))
  const shareOf = (name: string, plan = name): number =>
    (plans[name] ?? plans[plan] ?? largest) / largest || 1
  return providers.flatMap((provider): ReadonlyArray<T3Place> => {
    const { driver, instanceId } = provider
    const several = providers.filter((other) => other.driver === driver).length > 1
    const account = several ? { providerInstanceId: instanceId } : {}
    const known = hostOf(driver)
    const name = instanceId === driver ? (known ?? driver) : instanceId
    if (driver === "pi")
      // A plan of Pi is its model provider's, so its price goes by that name.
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
                share: shareOf(`${name}/${PROVIDERS[id].id}`),
                ...roomOf(provider, model, now, shareOf(`${name}/${PROVIDERS[id].id}`)),
              },
            ]
          : []
      })
    const model = known === "claude" || known === "agy" ? T3_MODELS[known][tier] : undefined
    const place: T3Place = {
      name,
      host: known ?? "pi",
      driver,
      target: known === undefined ? { driverKind: driver, ...account } : account,
      rank: rankOf(role, known === "codex" ? "openai-codex" : (known ?? "")),
      share: shareOf(name),
      ...roomOf(provider, model, now, shareOf(name)),
    }
    const others = known === undefined ? [] : (T3_OTHER_MODELS[known]?.[tier] ?? [])
    return [
      place,
      // The provider's other models are a place of their own only while a limit apart covers them.
      ...others.flatMap(({ family, model: other }): ReadonlyArray<T3Place> => {
        const apart = provider.limits?.windows.some(
          (window) => counts(window, other) && !counts(window, model),
        )
        const otherName = `${name}/${family}`
        return apart === true
          ? [
              {
                ...place,
                name: otherName,
                target: { ...account, model: other },
                // The limit apart is the smaller one, so it comes after the provider's own models.
                rank: place.rank + 0.5,
                share: shareOf(otherName, name),
                ...roomOf(provider, other, now, shareOf(otherName, name)),
              },
            ]
          : []
      }),
    ]
  })
}

/**
 * The place to run a specialist of `role`, with the reason; undefined when none has room. Each plan
 * is judged by what is used against how much of its period has passed, keeping the 20% and 5%
 * floors so work sent before a reset does not hit a nearly spent limit. Small work goes where pace
 * leaves the most room, which in a smaller plan counts for less; work that needs judgment keeps the
 * order of who does it best, except that a plan more than 10 points ahead of its pace gives way to
 * one with room (or the one least ahead when all are). A limit of hours that runs out early counts
 * before one of weeks, because it stops the work half done. When period or reset is unknown, pace
 * falls back to assuming half the period has passed. An unknown reading comes after a known one and
 * before a provider that is near its limit, because T3 Code may not be signed in there; `own`, the
 * driver of the session, is known to be.
 */
export const recommendedPlace = (
  places: ReadonlyArray<T3Place>,
  role: RoleTask,
  own: string,
): { readonly place: T3Place; readonly reason: string } | undefined => {
  const small = routeFor(role).tier === "default"
  const paceScore = ({ left, pace, share }: T3Place): number => {
    const score = pace ?? (left === undefined ? 0 : left - 50)
    return score > 0 ? score * share : score
  }
  const ahead = (place: T3Place): boolean => place.left !== undefined && paceScore(place) < AHEAD
  const unsure = ({ left, driver }: T3Place) => Number(left === undefined && driver !== own)
  const bucket = ({ left, use, driver }: T3Place): number => {
    if (left === undefined) return driver === own ? 1 : 2
    return use === "any" ? 0 : 1
  }
  const candidates = places.filter(({ use }) => use === "any" || (small && use === "small"))
  const [place] = candidates.toSorted((a, b) =>
    small
      ? bucket(a) - bucket(b) ||
        Number(a.cutsWork) - Number(b.cutsWork) ||
        paceScore(b) - paceScore(a) ||
        (b.left ?? 0) - (a.left ?? 0) ||
        a.rank - b.rank
      : unsure(a) - unsure(b) ||
        Number(a.cutsWork) - Number(b.cutsWork) ||
        Number(ahead(a)) - Number(ahead(b)) ||
        (ahead(a) && ahead(b) ? paceScore(b) - paceScore(a) : 0) ||
        a.rank - b.rank ||
        paceScore(b) - paceScore(a) ||
        (b.left ?? 0) - (a.left ?? 0),
  )
  if (place === undefined) return undefined
  const skippedBetter =
    !small && candidates.some((other) => unsure(other) === 0 && other.rank < place.rank)
  const reason = small
    ? place.pace === undefined
      ? "small work goes to the plan with the most left"
      : "small work goes to the plan with the most room for its pace"
    : skippedBetter
      ? ahead(place)
        ? "every plan with room is ahead of its pace, so this goes to the one least ahead"
        : "the better-ranked plan is ahead of its pace, so this goes to the next one with room"
      : "this work goes to who does it best among those with room"
  return { place, reason }
}
