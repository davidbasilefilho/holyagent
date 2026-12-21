import type { PiProvider } from "../config/schema.ts"
import type { RoleTask } from "../domain/route.ts"

/**
 * The kinds of work the provider choice distinguishes. `orchestration` is the root's; the others
 * group the 18 specialists by what makes one model better than another for them.
 *
 * - `visual`: Worker.visual and Reviewer.visual, which take image input.
 * - `writing`: Librarian.research and Reviewer.artifact, which produce and judge prose.
 * - `light`: lookups, maps, mechanical edits, command procedures and gate runs; cheap work.
 * - `engineering`: tracing, implementation, integration, debugging and every code, test, security and
 *   audit review; the work where the strongest model matters most.
 */
export type Domain = "orchestration" | "visual" | "writing" | "light" | "engineering"

/** The domain of every role: one record, so a role added to `RoleTask` fails here until it has one. */
export const ROLE_DOMAIN: Readonly<Record<RoleTask, Exclude<Domain, "orchestration">>> = {
  "Explorer.map": "light",
  "Explorer.lookup": "light",
  "Explorer.trace": "engineering",
  "Librarian.lookup": "light",
  "Librarian.research": "writing",
  "Worker.mechanical": "light",
  "Worker.implementation": "engineering",
  "Worker.integration": "engineering",
  "Worker.operations": "light",
  "Worker.validation": "light",
  "Worker.debugging": "engineering",
  "Worker.visual": "visual",
  "Reviewer.visual": "visual",
  "Reviewer.code": "engineering",
  "Reviewer.testing": "engineering",
  "Reviewer.audit": "engineering",
  "Reviewer.security": "engineering",
  "Reviewer.artifact": "writing",
}

/**
 * What an order entry rests on. `maintainer` is the maintainer's ranking, which wins where the data
 * disagrees; `evidence` cites the row of docs/reference/routing-evidence.md that places the
 * provider. Every entry carries one, so a placement is never an unexplained preference.
 */
export type Basis =
  | {
      readonly kind: "maintainer"
      readonly point: string
      /** Evidence rows that corroborate the point, or the conflicts with it, as `E<n>: ...`. */
      readonly evidence?: string
    }
  | { readonly kind: "evidence"; readonly row: string }

/** One provider's place in a domain's order, with its basis. */
export interface OrderEntry {
  readonly provider: PiProvider
  readonly basis: Basis
}

const maintainer = (point: string, evidence?: string): Basis =>
  evidence === undefined ? { kind: "maintainer", point } : { kind: "maintainer", point, evidence }
const evidence = (row: string): Basis => ({ kind: "evidence", row })

const GLM_OVER_KIMI = evidence(
  "E7, E8: arena Agent Task Outcome GLM-5.4 1170 over Kimi K3.1 Pro 1153 and Agent Steering 1153 over 1132; E5, E6: WebDev 1691 over 1681, WebDev 3D 1731 over 1706",
)
const GO_LAST = evidence(
  "E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it",
)

/**
 * The providers of each domain, best first. Where the maintainer's ranking and the collected data
 * disagree, the ranking decides and docs/reference/routing-evidence.md lists the conflict. A
 * provider that is enabled but absent from an order (none today) would follow the named ones in
 * written order.
 *
 * The maintainer's ranking: (1) Codex's gpt-6.3-astra leads orchestration, then MiniMax M4 above
 * GLM-5.4; (2) MiniMax M4 beats Kimi K3.1 Pro in everything except writing, but not Codex in
 * everything: visual and cheap work go to MiniMax first, writing to Kimi first, the rest to Codex
 * first; (3) GLM-5.4 serves debugging, reviewing and some implementation, below Codex's
 * gpt-6.3-astra and gpt-6.2-sol, above gpt-6.1-terra on visual work only (Terra may rank above it
 * elsewhere), and MiniMax M4 beats it in visual and orchestration. Where the ranking is silent the
 * evidence decides: quality is the AA Coding Agent Index at max (E1) with FrontierCode 2.0 per
 * level (E12, 1 of its 3 components) and the arena.ai leaderboards (E5 to E11), cost is MyPriors
 * (E2, E3), and E4 divides E1 or E12 by E2.
 */
export const DOMAIN_ORDER: Readonly<Record<Domain, ReadonlyArray<OrderEntry>>> = {
  orchestration: [
    {
      provider: "openai-codex",
      basis: maintainer(
        "(1) the root uses gpt-6.3-astra when Codex is enabled",
        "E7 and E8 hold no GPT-6.3 Astra row (arena.ai answered 403 on 2026-12-14) and E1 has no index for it (no SWE-Atlas-QnA row), so the data neither supports nor contradicts the choice; the root boards put GPT-6.1 Sol max 1282 above Sol 1244 and Terra level with Sol",
      ),
    },
    {
      provider: "minimax",
      basis: maintainer(
        "(1) MiniMax M4 leads orchestration; (3) above GLM-5.4; (2) above Kimi",
        "E7, E8: Agent Task Outcome M4 1226 over GLM-5.4 1170 and Kimi 1153; Agent Steering 1207 over 1153 and 1132",
      ),
    },
    { provider: "zai", basis: GLM_OVER_KIMI },
    { provider: "kimi-coding-global", basis: GLM_OVER_KIMI },
    { provider: "opencode-go", basis: GO_LAST },
  ],
  visual: [
    {
      provider: "minimax",
      basis: maintainer(
        "(2) visual work goes to MiniMax M4 first; (3) M4 beats GLM-5.4 in visual",
        "E5: WebDev M4 1731 over GLM-5.4 1691 and Kimi 1681 (AutoEval, unranked, 697 votes); no M4 row in E6 or E9",
      ),
    },
    {
      provider: "openai-codex",
      basis: maintainer(
        "(2) MiniMax does not beat Codex in everything; the visual rows run on gpt-6.2-sol, so GLM-5.4 stays above gpt-6.1-terra and below Sol on visual work",
        "E5, E6: WebDev Sol 1752 over M4 1731 and 3D Sol 1865 over GLM-5.4 1731; WebDev GLM-5.4 and Terra tie at 1691",
      ),
    },
    { provider: "zai", basis: GLM_OVER_KIMI },
    { provider: "kimi-coding-global", basis: GLM_OVER_KIMI },
    { provider: "opencode-go", basis: GO_LAST },
  ],
  light: [
    {
      provider: "minimax",
      basis: maintainer(
        "(2) cheap work goes to MiniMax M3.1 Flash first",
        "E5, E7, E8: M3.1 Flash is below GLM-5.3-Flash on WebDev (1584 against 1613) and Task Outcome (1038 against 1078) and above it on Steering (1056 against 1030): mixed",
      ),
    },
    {
      provider: "openai-codex",
      basis: evidence(
        "E1, E12, E2, E4: GPT-6.2 Sol medium FrontierCode 38.29 (1 of 3 components) / $0.0228317 = 1,677 points per dollar, the best level of a routed model whose index at max reaches the floor of 30; GPT-6 Luna's index at max is 29.57 on Codex, below it, and none on Pi",
      ),
    },
    {
      provider: "zai",
      basis: evidence(
        "E2: MyPriors GLM-5.3-Flash $0.02 per task; Kimi has one tier and no published task cost",
      ),
    },
    {
      provider: "kimi-coding-global",
      basis: evidence(
        "E2: no flash tier and no published per-task cost, so after the providers that have one",
      ),
    },
    { provider: "opencode-go", basis: GO_LAST },
  ],
  writing: [
    {
      provider: "kimi-coding-global",
      basis: maintainer(
        "(2) writing goes to Kimi K3.1 Pro first",
        "E10: Creative Writing Kimi 1451 over GPT-6.2 Sol 1436 and level with GPT-6.1 Sol 1452 and Terra 1450; MiniMax and GLM-5.4 are absent",
      ),
    },
    {
      provider: "openai-codex",
      basis: maintainer(
        "(2) everything but visual, light and writing goes to Codex first",
        "E10: Terra 1450 and GPT-6.1 Sol 1452 level with Kimi",
      ),
    },
    {
      provider: "minimax",
      basis: maintainer(
        "(3) M4 beats GLM-5.4 in orchestration and visual; no writing data for either",
      ),
    },
    {
      provider: "zai",
      basis: maintainer("(3) GLM-5.4 serves debugging, reviewing and implementation, not writing"),
    },
    { provider: "opencode-go", basis: GO_LAST },
  ],
  engineering: [
    {
      provider: "openai-codex",
      basis: maintainer(
        "(2) everything else goes to Codex first; (3) gpt-6.3-astra above GLM-5.4",
        "E11 holds no GPT-6.3 Astra row (arena.ai answered 403 on 2026-12-14); Text Coding GPT-6.1 Sol 1544 and Terra 1541 are above GPT-6.2 Sol 1514, which the light roles still run: a conflict with Codex first",
      ),
    },
    {
      provider: "zai",
      basis: maintainer(
        "(3) GLM-5.4 serves debugging, reviewing and implementation, below gpt-6.3-astra; gpt-6.1-terra may rank above it outside visual work",
        "E6 to E8: Terra max is at or above GLM-5.4 max on 3D (1742 over 1731), Task Outcome (1240 over 1170) and Steering (1219 over 1153), which agrees",
      ),
    },
    {
      provider: "minimax",
      basis: maintainer(
        "(2) M4 beats Kimi K3.1 Pro outside writing; M4 above GLM-5.4 only in visual and orchestration",
        "E5, E7, E8: M4 is above GLM-5.4 on WebDev, Task Outcome and Steering too: a conflict with GLM-5.4 second",
      ),
    },
    {
      provider: "kimi-coding-global",
      basis: maintainer(
        "(2) below M4 outside writing",
        "E7, E8: Kimi 1153 and 1132 are below M4 1226 and 1207",
      ),
    },
    { provider: "opencode-go", basis: GO_LAST },
  ],
}

/**
 * The providers of a domain in order, limited to the enabled ones; an enabled provider the order
 * does not name follows in the written order.
 */
export const providersFor = (
  domain: Domain,
  enabled: ReadonlyArray<PiProvider>,
): ReadonlyArray<PiProvider> => {
  const named = DOMAIN_ORDER[domain].map((entry) => entry.provider)
  const present = new Set(enabled)
  return [
    ...named.filter((provider) => present.has(provider)),
    ...[...present].filter((provider) => !named.includes(provider)),
  ]
}

/** The providers in the root's order (the orchestration order): the first is the root's provider. */
export const orchestrationOrder = (written: ReadonlyArray<PiProvider>): ReadonlyArray<PiProvider> =>
  providersFor("orchestration", written)

/**
 * The writers whose work each reviewer judges: the reviewer takes the next provider of its order
 * when the first is the provider of one of them, so no writer shares a provider with its reviewer
 * while another provider is eligible. The light writers (Worker.mechanical, Worker.operations) are
 * chosen for cost and make bounded edits the root verifies, so they are not part of the relation.
 */
export const REVIEWS: Readonly<Partial<Record<RoleTask, ReadonlyArray<RoleTask>>>> = {
  "Reviewer.code": ["Worker.implementation", "Worker.integration", "Worker.debugging"],
  "Reviewer.testing": ["Worker.implementation", "Worker.integration", "Worker.debugging"],
  "Reviewer.audit": ["Worker.implementation", "Worker.integration", "Worker.debugging"],
  "Reviewer.security": ["Worker.implementation", "Worker.integration", "Worker.debugging"],
  "Reviewer.artifact": ["Worker.implementation", "Worker.integration", "Worker.debugging"],
  "Reviewer.visual": ["Worker.visual"],
}
