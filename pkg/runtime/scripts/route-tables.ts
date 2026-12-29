import { join } from "node:path"

import { PROVIDER_ROUTES, profileRoute, type PiProvider } from "@holyagent/core/config/schema.ts"
import { ROLE_METHODS } from "@holyagent/core/domain/methods.ts"
import { BASE_AGENTS, RoleTask, ROUTES, Tier } from "@holyagent/core/domain/route.ts"
import { T3_DRIVERS, T3_MODELS, T3_OTHER_MODELS } from "@holyagent/core/domain/t3.ts"
import { DOMAIN_ORDER, ROLE_DOMAIN } from "@holyagent/core/pi/domains.ts"
import { PROVIDERS } from "@holyagent/core/pi/provider.ts"

import { firstPassPrompt } from "../src/prompts/index.ts"

// The Blood program chooses agents and models by the tables of the TypeScript, which it cannot read
// while it builds, so its copy of them is written here.

const providers = Object.keys(PROVIDER_ROUTES) as ReadonlyArray<PiProvider>
const text = (value: string) => JSON.stringify(value).replaceAll("$", "\\$")
/** The name Blood has for `Worker.implementation`, `openai-codex` or `light`. */
const variant = (name: string) =>
  `.${name.replace(/(?:^|[.-])(\w)/g, (_, letter: string) => letter.toUpperCase())}`

/** The arms of a `match`, one for all keys with the same result. */
const arms = (rows: ReadonlyArray<readonly [key: string, result: string]>, indent: string) => {
  const keys = new Map<string, Array<string>>()
  for (const [key, result] of rows) keys.set(result, [...(keys.get(result) ?? []), variant(key)])
  return [...keys].map(([result, names]) => `${indent}${names.join(" | ")} => ${result}`).join("\n")
}
const byRole = (result: (role: RoleTask) => string, indent = "        ") =>
  arms(
    RoleTask.literals.map((role) => [role, result(role)]),
    indent,
  )
const list = (values: ReadonlyArray<string>) => `[${values.join(", ")}]`

const choices = (profile: "normal" | "fast") =>
  arms(
    providers.map((provider) => {
      const rows = byRole((role) => {
        const { model, thinking } = profileRoute(provider, role, profile)
        return `PiChoice { model: ${text(model)}, thinking: ${text(thinking)} }`
      }, "            ")
      return [provider, `match role {\n${rows}\n        }`]
    }),
    "        ",
  )

const models = (["claude", "agy"] as const).map((host) => [
  host,
  `match tier {\n${arms(
    Tier.literals.map((tier) => [tier, `.Some(${text(T3_MODELS[host][tier])})`]),
    "            ",
  )}\n        }`,
]) satisfies ReadonlyArray<readonly [string, string]>

const others = Object.entries(T3_OTHER_MODELS).map(
  ([host, tiers]) =>
    [
      host,
      `match tier {\n${arms(
        Tier.literals.map((tier) => [
          tier,
          list(
            (tiers[tier] ?? []).map(
              ({ family, model }) =>
                `OtherModel { family: ${text(family)}, model: ${text(model)} }`,
            ),
          ),
        ]),
        "            ",
      )}\n        }`,
    ] as const,
)

const ownAgents = [
  ...new Set([...BASE_AGENTS.map(({ name }) => name), ...ROUTES.map(({ agent }) => agent)]),
].toSorted()

const firstPass = byRole((role) => {
  const prompt = firstPassPrompt(role)
  if (prompt?.includes('"#')) throw new Error(`the prompt of ${role}: \`"#\` ends a raw string`)
  return prompt === undefined ? ".None" : `.Some(r#"${prompt}"#)`
})

await Bun.write(
  join(import.meta.dir, "../../route/tables.blood"),
  `/// Who does which work, on what. \`mise run build\` writes this file from the tables in pkg/core/src/domain,
/// pkg/core/src/pi and pkg/runtime/src/prompts, so change those.
namespace route

/// What T3 Code calls the agent of a host.
pub fn AgentHost.driver(host: AgentHost) -> str {
    match host {
${arms(
  Object.entries({ ...T3_DRIVERS, pi: "pi" }).map(([host, driver]) => [host, text(driver)]),
  "        ",
)}
    }
}

/// The model of a tier as T3 Code's catalog names it, for a host whose own files do not name one there.
priv fn t3_model(host: AgentHost, tier: state.Tier) -> Option<str> {
    match host {
${arms(models, "        ")}
        .Codex | .Pi => .None
    }
}

/// The models of a host that may have a limit apart from the one of \`t3_model\`.
priv fn other_models(host: AgentHost, tier: state.Tier) -> Vec<OtherModel> {
    match host {
${arms(others, "        ")}
        ${(["claude", "codex", "agy", "pi"] as const)
          .filter((host) => !(host in T3_OTHER_MODELS))
          .map(variant)
          .join(" | ")} => []
    }
}

/// The model providers of Pi, the one that does the work of \`role\` best first.
priv fn best_for(role: state.RoleTask) -> Vec<PiProvider> {
    match role {
${byRole((role) => list(DOMAIN_ORDER[ROLE_DOMAIN[role]].map(({ provider }) => variant(provider))))}
    }
}

/// The model providers of Pi, the one a root runs on first when several are on.
priv fn best_for_root() -> Vec<PiProvider> {
    ${list(DOMAIN_ORDER.orchestration.map(({ provider }) => variant(provider)))}
}

/// The name of a provider in Pi's catalog.
fn PiProvider.id(provider: PiProvider) -> str {
    match provider {
${arms(
  providers.map((provider) => [provider, text(PROVIDERS[provider].id)]),
  "        ",
)}
    }
}

/// What a provider of Pi runs \`role\` on.
priv fn usual_choice(provider: PiProvider, role: state.RoleTask) -> PiChoice {
    match provider {
${choices("normal")}
    }
}

/// What a provider of Pi runs \`role\` on in the profile \`fast\`.
priv fn fast_choice(provider: PiProvider, role: state.RoleTask) -> PiChoice {
    match provider {
${choices("fast")}
    }
}

/// Whether \`name\` is an agent of HolyAgent, or was one in an earlier version.
pub fn is_own_agent(name: str) -> bool {
    name is ${ownAgents.map(text).join(" | ")}
}

/// The files of the skill \`methods\` that a role works by, without their extension.
pub fn methods_of(role: state.RoleTask) -> Vec<str> {
    match role {
${byRole((role) => list((ROLE_METHODS[role] ?? []).map(text)))}
    }
}

/// What a brief for Pi starts with, for a role that has a prompt of its own there.
pub fn first_pass(role: state.RoleTask) -> Option<str> {
    match role {
${firstPass}
    }
}
`,
)
