import type { PiProvider } from "../config/schema.ts"
import type { RoleTask } from "../domain/route.ts"

/**
 * The kinds of work the provider choice distinguishes. `orchestration` is the root's; the others
 * group the 18 roles by what makes one model better than another for them.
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
  "E8, E6: arena Agent Steering GLM-5.4 1153 over Kimi K3.1 Pro 1132 and WebDev 3D 1731 over 1706; E7, E5: level, with overlapping intervals, on Task Outcome (1151 against 1169) and WebDev (1694 against 1683)",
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
 * gpt-6.3-astra, and MiniMax M4 beats it in visual and orchestration. Where the ranking is silent
 * the evidence decides: quality is the AA Coding Agent Index at max (E1) with FrontierCode 2.0 per
 * level (E12, 1 of its 3 components) and the arena.ai leaderboards (E5 to E11), cost is MyPriors
 * (E2, E3), and E4 divides E1 or E12 by E2.
 */
export const DOMAIN_ORDER: Readonly<Record<Domain, ReadonlyArray<OrderEntry>>> = {
  orchestration: [
    {
      provider: "openai-codex",
      basis: maintainer(
        "(1) the root uses gpt-6.3-astra when Codex is enabled",
        "E7: Agent Task Outcome Astra max 1503 leads every routed model, ahead of Claude Opus 5.6 high 1469 with overlapping intervals; no Astra row in E8, and no E1 index for it (no SWE-Atlas-QnA row)",
      ),
    },
    {
      provider: "minimax",
      basis: maintainer(
        "(1) MiniMax M4 leads orchestration; (3) above GLM-5.4; (2) above Kimi",
        "E7, E8: Agent Task Outcome M4 1264 over Kimi 1169 and GLM-5.4 1151; Agent Steering 1207 over GLM-5.4 1153 and Kimi 1132",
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
        "E5: WebDev M4 1735 over GLM-5.4 1694 and Kimi 1683; E9: Vision M4 1253 below GLM-5.4 1275, a conflict; no M4 row in E6",
      ),
    },
    {
      provider: "openai-codex",
      basis: maintainer(
        "(2) visual work goes to MiniMax M4 first, then Codex; (3) gpt-6.3-astra above GLM-5.4",
        "E5, E9: WebDev Astra 1936 over M4 1735 and GLM-5.4 1694, Vision 1361 over 1253 and 1275: a conflict with MiniMax first; no Astra row in E6",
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
        "E5, E7, E8: M3.1 Flash is below GLM-5.3-Flash on WebDev (1582 against 1612) and Task Outcome (1048 against 1077) and above it on Steering (1056 against 1030): mixed",
      ),
    },
    {
      provider: "openai-codex",
      basis: evidence(
        "E12, E2, E4: GPT-6.3 Astra medium FrontierCode 35.3 (1 of 3 components) / $0.0229892 = 1,536 points per dollar, the best level a route may run; E1: its two published components alone put its index at max at 37.43 or more, over the floor of 30, and GPT-6 Luna's is 29.57, below it",
      ),
    },
    {
      provider: "zai",
      basis: evidence(
        "E2: MyPriors GLM-5.3-Flash $0.21 per task at max against Kimi K3.2 Flash $1.09",
      ),
    },
    {
      provider: "kimi-coding-global",
      basis: evidence(
        "E2: MyPriors Kimi K3.2 Flash $0.53 per task at high, the level its rows run at, the dearest flash model with a published cost",
      ),
    },
    { provider: "opencode-go", basis: GO_LAST },
  ],
  writing: [
    {
      provider: "kimi-coding-global",
      basis: maintainer(
        "(2) writing goes to Kimi K3.1 Pro first",
        "E10: Creative Writing Kimi K3.1 Pro 1453 over MiniMax M4 1419, but below GPT-6.3 Astra 1547: a conflict with Kimi first; GLM-5.4 is absent",
      ),
    },
    {
      provider: "openai-codex",
      basis: maintainer(
        "(2) everything but visual, light and writing goes to Codex first",
        "E10: Creative Writing Astra 1547 is the best of the routed models",
      ),
    },
    {
      provider: "minimax",
      basis: maintainer(
        "(3) M4 beats GLM-5.4 in orchestration and visual",
        "E10: Creative Writing M4 1419; GLM-5.4 is absent",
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
        "E11: Text Coding Astra 1584 over Kimi K3.1 Pro 1542 and M4 1511; GLM-5.4 is absent",
      ),
    },
    {
      provider: "zai",
      basis: maintainer(
        "(3) GLM-5.4 serves debugging, reviewing and implementation, below gpt-6.3-astra",
        "E5, E7, E9: Astra max is above GLM-5.4 max on WebDev (1936 over 1694), Task Outcome (1503 over 1151) and Vision (1361 over 1275), which agrees",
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
        "E7, E11: Kimi K3.2 Flash, which runs these roles, is level with M4 on Task Outcome (1273 against 1264) and Text Coding (1507 against 1511), so the data does not separate them",
      ),
    },
    { provider: "opencode-go", basis: GO_LAST },
  ],
}

/**
 * The providers in the root's order (the orchestration order), limited to the enabled ones; an
 * enabled provider the order does not name follows in the written order. The first is the root's
 * default provider when `pi.providers` is set.
 */
export const orchestrationOrder = (
  written: ReadonlyArray<PiProvider>,
): ReadonlyArray<PiProvider> => {
  const named = DOMAIN_ORDER.orchestration.map((entry) => entry.provider)
  const present = new Set(written)
  return [
    ...named.filter((provider) => present.has(provider)),
    ...[...present].filter((provider) => !named.includes(provider)),
  ]
}
