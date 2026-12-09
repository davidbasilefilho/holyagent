import type { ExtensionAPI, ToolInfo } from "@earendil-works/pi-coding-agent"

import {
  type PiPackageName,
  piPackageSourceMatches,
} from "../../../runtime/src/config/pi-packages.ts"
import { PI_TOOL_ALIASES } from "../../../runtime/src/domain/host.ts"
import { reportsToolExposure } from "./host-features.ts"

const ALIAS_PACKAGES: Readonly<Record<string, PiPackageName>> = {
  Agent: "@tintinweb/pi-subagents",
  SubagentWorkflow: "@tintinweb/pi-subagents",
  "fff-multi-grep": "@ff-labs/pi-fff",
}

/**
 * The note that keeps HolyAgent's text callable in a session where an alias is not registered: the
 * instructions and the command output name `agent`, `subagent_workflow` and `fff_multi_grep`, but a
 * host that reports no tool exposure, a project that turns HolyAgent off for its root, or a package
 * other than the pinned one leaves the original name as the only one the session lists. For each
 * original the session lists without its alias, and whose alias `text` (the HolyAgent text in the
 * prompt) names in backticks, the note names the original to call; it is undefined when no such
 * tool is missing its alias, so the common case adds nothing to the prompt.
 */
export const aliasFallbackNote = (
  listed: ReadonlyArray<string>,
  text: string,
): string | undefined => {
  const missing = Object.entries(PI_TOOL_ALIASES).filter(
    ([alias, original]) =>
      listed.includes(original) && !listed.includes(alias) && text.includes(`\`${alias}\``),
  )
  return missing.length === 0
    ? undefined
    : `Tool names in this session: call ${missing
        .map(([alias, original]) => `\`${original}\` where HolyAgent's text says \`${alias}\``)
        .join(", ")}.`
}

/**
 * Only a tool from the inspected package, at a version inside the range HolyAgent was checked
 * against, has known argument-preparation behavior.
 */
export const isPinnedAliasTarget = (target: ToolInfo): boolean => {
  const name = ALIAS_PACKAGES[target.name]
  return (
    name !== undefined &&
    target.sourceInfo?.origin === "package" &&
    piPackageSourceMatches(name, target.sourceInfo.source)
  )
}

/** Whether Pi exposes a target to nested tool calls in its current loadout. */
export const aliasTargetCallable = (target: ToolInfo, active: ReadonlyArray<string>): boolean =>
  target.exposure === "direct"
    ? active.includes(target.name)
    : target.exposure === "codemode" || target.exposure === "deferred"

/** Register only known, collision-free aliases; every invocation traverses Pi's nested pipeline. */
export const registerToolAliases = (
  pi: ExtensionAPI,
  allowed: () => boolean = () => true,
  isSupported: (target: ToolInfo) => boolean = isPinnedAliasTarget,
): ReadonlyArray<string> => {
  // An alias hides its original's declaration through the loadout, which only a host that reports
  // tool exposure supports; any other host gets no alias.
  if (!reportsToolExposure(pi)) return []
  const registered: Array<string> = []
  for (const [alias, original] of Object.entries(PI_TOOL_ALIASES)) {
    const tools = pi.getAllTools()
    const target = tools.find((tool) => tool.name === original)
    if (
      target === undefined ||
      tools.some((tool) => tool.name === alias) ||
      !isSupported(target) ||
      !aliasTargetCallable(target, pi.getActiveTools())
    )
      continue
    const schema = JSON.stringify(target.parameters)
    registered.push(alias)
    pi.registerTool({
      name: alias,
      label: alias,
      description: target.description,
      parameters: target.parameters,
      exposure: target.exposure,
      defaultActive: pi.getActiveTools().includes(original),
      ...(target.promptGuidelines === undefined
        ? {}
        : { promptGuidelines: target.promptGuidelines }),
      ...(target.annotations === undefined ? {} : { annotations: target.annotations }),
      prepareLoadout: () => ({ hiddenDeclarations: [original] }),
      execute: async (_id, args, signal, onUpdate, ctx) => {
        if (!allowed())
          return {
            content: [
              { type: "text", text: "HolyAgent's Pi configuration is disabled or unavailable." },
            ],
            details: {},
            isError: true,
          }
        const current = pi.getAllTools().find((tool) => tool.name === original)
        if (
          current === undefined ||
          !isSupported(current) ||
          current.sourceInfo.path !== target.sourceInfo.path ||
          current.sourceInfo.source !== target.sourceInfo.source ||
          !aliasTargetCallable(current, pi.getActiveTools()) ||
          JSON.stringify(current.parameters) !== schema
        )
          return {
            content: [
              {
                type: "text",
                text: `The target ${original} is no longer callable with its registered schema.`,
              },
            ],
            details: {},
            isError: true,
          }
        const result = await ctx.executeTool(original, args, {
          ...(signal === undefined ? {} : { signal }),
          ...(onUpdate === undefined ? {} : { onUpdate }),
        })
        return { ...result.result, isError: result.isError || result.result.isError === true }
      },
    })
  }
  return registered
}
