import type { PiFamily } from "../instructions/families.ts"
import glmAsking from "../instructions/glm-5.4/root/asking.md" with { type: "text" }
import glmAssignments from "../instructions/glm-5.4/root/assignments.md" with { type: "text" }
import glmContext from "../instructions/glm-5.4/root/context.md" with { type: "text" }
import glmDelegating from "../instructions/glm-5.4/root/delegating.md" with { type: "text" }
import glmDispatch from "../instructions/glm-5.4/root/dispatch.md" with { type: "text" }
import glmEvidenceAndSteering from "../instructions/glm-5.4/root/evidence-and-steering.md" with { type: "text" }
import glmIdentity from "../instructions/glm-5.4/root/identity.md" with { type: "text" }
import glmRecoverWork from "../instructions/glm-5.4/root/recover-work.md" with { type: "text" }
import glmRouting from "../instructions/glm-5.4/root/routing.md" with { type: "text" }
import glmSkills from "../instructions/glm-5.4/root/skills.md" with { type: "text" }
import glmTaskList from "../instructions/glm-5.4/root/task-list.md" with { type: "text" }
import glmUserMessages from "../instructions/glm-5.4/root/user-messages.md" with { type: "text" }
import glmVersionControl from "../instructions/glm-5.4/root/version-control.md" with { type: "text" }
import glmWorkflows from "../instructions/glm-5.4/root/workflows.md" with { type: "text" }
import glmHistoryRules from "../instructions/glm-5.4/shared/history-rules.md" with { type: "text" }
import glmPrecedence from "../instructions/glm-5.4/shared/precedence.md" with { type: "text" }
import glmRecords from "../instructions/glm-5.4/shared/records.md" with { type: "text" }
import glmSearch from "../instructions/glm-5.4/shared/search.md" with { type: "text" }
import glmWriting from "../instructions/glm-5.4/shared/writing.md" with { type: "text" }
import gpt62Asking from "../instructions/gpt-6.2/root/asking.md" with { type: "text" }
import gpt62Assignments from "../instructions/gpt-6.2/root/assignments.md" with { type: "text" }
import gpt62Context from "../instructions/gpt-6.2/root/context.md" with { type: "text" }
import gpt62Delegating from "../instructions/gpt-6.2/root/delegating.md" with { type: "text" }
import gpt62Dispatch from "../instructions/gpt-6.2/root/dispatch.md" with { type: "text" }
import gpt62EvidenceAndSteering from "../instructions/gpt-6.2/root/evidence-and-steering.md" with { type: "text" }
import gpt62Identity from "../instructions/gpt-6.2/root/identity.md" with { type: "text" }
import gpt62RecoverWork from "../instructions/gpt-6.2/root/recover-work.md" with { type: "text" }
import gpt62Routing from "../instructions/gpt-6.2/root/routing.md" with { type: "text" }
import gpt62Skills from "../instructions/gpt-6.2/root/skills.md" with { type: "text" }
import gpt62TaskList from "../instructions/gpt-6.2/root/task-list.md" with { type: "text" }
import gpt62UserMessages from "../instructions/gpt-6.2/root/user-messages.md" with { type: "text" }
import gpt62VersionControl from "../instructions/gpt-6.2/root/version-control.md" with { type: "text" }
import gpt62Workflows from "../instructions/gpt-6.2/root/workflows.md" with { type: "text" }
import gpt62HistoryRules from "../instructions/gpt-6.2/shared/history-rules.md" with { type: "text" }
import gpt62Precedence from "../instructions/gpt-6.2/shared/precedence.md" with { type: "text" }
import gpt62Records from "../instructions/gpt-6.2/shared/records.md" with { type: "text" }
import gpt62Search from "../instructions/gpt-6.2/shared/search.md" with { type: "text" }
import gpt62Writing from "../instructions/gpt-6.2/shared/writing.md" with { type: "text" }
import gptAsking from "../instructions/gpt-6/root/asking.md" with { type: "text" }
import gptAssignments from "../instructions/gpt-6/root/assignments.md" with { type: "text" }
import gptContext from "../instructions/gpt-6/root/context.md" with { type: "text" }
import gptDelegating from "../instructions/gpt-6/root/delegating.md" with { type: "text" }
import gptDispatch from "../instructions/gpt-6/root/dispatch.md" with { type: "text" }
import gptEvidenceAndSteering from "../instructions/gpt-6/root/evidence-and-steering.md" with { type: "text" }
import gptIdentity from "../instructions/gpt-6/root/identity.md" with { type: "text" }
import gptRecoverWork from "../instructions/gpt-6/root/recover-work.md" with { type: "text" }
import gptRouting from "../instructions/gpt-6/root/routing.md" with { type: "text" }
import gptSkills from "../instructions/gpt-6/root/skills.md" with { type: "text" }
import gptTaskList from "../instructions/gpt-6/root/task-list.md" with { type: "text" }
import gptUserMessages from "../instructions/gpt-6/root/user-messages.md" with { type: "text" }
import gptVersionControl from "../instructions/gpt-6/root/version-control.md" with { type: "text" }
import gptWorkflows from "../instructions/gpt-6/root/workflows.md" with { type: "text" }
import gptHistoryRules from "../instructions/gpt-6/shared/history-rules.md" with { type: "text" }
import gptPrecedence from "../instructions/gpt-6/shared/precedence.md" with { type: "text" }
import gptRecords from "../instructions/gpt-6/shared/records.md" with { type: "text" }
import gptSearch from "../instructions/gpt-6/shared/search.md" with { type: "text" }
import gptWriting from "../instructions/gpt-6/shared/writing.md" with { type: "text" }
import kimiAsking from "../instructions/kimi-k3.1/root/asking.md" with { type: "text" }
import kimiAssignments from "../instructions/kimi-k3.1/root/assignments.md" with { type: "text" }
import kimiContext from "../instructions/kimi-k3.1/root/context.md" with { type: "text" }
import kimiDelegating from "../instructions/kimi-k3.1/root/delegating.md" with { type: "text" }
import kimiDispatch from "../instructions/kimi-k3.1/root/dispatch.md" with { type: "text" }
import kimiEvidenceAndSteering from "../instructions/kimi-k3.1/root/evidence-and-steering.md" with { type: "text" }
import kimiIdentity from "../instructions/kimi-k3.1/root/identity.md" with { type: "text" }
import kimiRecoverWork from "../instructions/kimi-k3.1/root/recover-work.md" with { type: "text" }
import kimiRouting from "../instructions/kimi-k3.1/root/routing.md" with { type: "text" }
import kimiSkills from "../instructions/kimi-k3.1/root/skills.md" with { type: "text" }
import kimiTaskList from "../instructions/kimi-k3.1/root/task-list.md" with { type: "text" }
import kimiUserMessages from "../instructions/kimi-k3.1/root/user-messages.md" with { type: "text" }
import kimiVersionControl from "../instructions/kimi-k3.1/root/version-control.md" with { type: "text" }
import kimiWorkflows from "../instructions/kimi-k3.1/root/workflows.md" with { type: "text" }
import kimiHistoryRules from "../instructions/kimi-k3.1/shared/history-rules.md" with { type: "text" }
import kimiPrecedence from "../instructions/kimi-k3.1/shared/precedence.md" with { type: "text" }
import kimiRecords from "../instructions/kimi-k3.1/shared/records.md" with { type: "text" }
import kimiSearch from "../instructions/kimi-k3.1/shared/search.md" with { type: "text" }
import kimiWriting from "../instructions/kimi-k3.1/shared/writing.md" with { type: "text" }
import minimaxAsking from "../instructions/minimax-m4/root/asking.md" with { type: "text" }
import minimaxAssignments from "../instructions/minimax-m4/root/assignments.md" with { type: "text" }
import minimaxContext from "../instructions/minimax-m4/root/context.md" with { type: "text" }
import minimaxDelegating from "../instructions/minimax-m4/root/delegating.md" with { type: "text" }
import minimaxDispatch from "../instructions/minimax-m4/root/dispatch.md" with { type: "text" }
import minimaxEvidenceAndSteering from "../instructions/minimax-m4/root/evidence-and-steering.md" with { type: "text" }
import minimaxIdentity from "../instructions/minimax-m4/root/identity.md" with { type: "text" }
import minimaxRecoverWork from "../instructions/minimax-m4/root/recover-work.md" with { type: "text" }
import minimaxRouting from "../instructions/minimax-m4/root/routing.md" with { type: "text" }
import minimaxSkills from "../instructions/minimax-m4/root/skills.md" with { type: "text" }
import minimaxTaskList from "../instructions/minimax-m4/root/task-list.md" with { type: "text" }
import minimaxUserMessages from "../instructions/minimax-m4/root/user-messages.md" with { type: "text" }
import minimaxVersionControl from "../instructions/minimax-m4/root/version-control.md" with { type: "text" }
import minimaxWorkflows from "../instructions/minimax-m4/root/workflows.md" with { type: "text" }
import minimaxHistoryRules from "../instructions/minimax-m4/shared/history-rules.md" with { type: "text" }
import minimaxPrecedence from "../instructions/minimax-m4/shared/precedence.md" with { type: "text" }
import minimaxRecords from "../instructions/minimax-m4/shared/records.md" with { type: "text" }
import minimaxSearch from "../instructions/minimax-m4/shared/search.md" with { type: "text" }
import minimaxWriting from "../instructions/minimax-m4/shared/writing.md" with { type: "text" }
import { stripCitations } from "../instructions/skills.ts"

/**
 * The sections of the root prompt as files of a family's `root/` folder, in prompt order: the same
 * files in the same order as the Claude root agent (`ROOT_SECTIONS`), which a test compares. The
 * history rules are the list that the version-control rules' last line introduces, so they join
 * with a single newline.
 */
export const PI_ROOT_SECTIONS: ReadonlyArray<string> = [
  "identity.md",
  "../shared/precedence.md",
  "../shared/writing.md",
  "delegating.md",
  "dispatch.md",
  "task-list.md",
  "../shared/records.md",
  "recover-work.md",
  "user-messages.md",
  "evidence-and-steering.md",
  "routing.md",
  "context.md",
  "workflows.md",
  "../shared/search.md",
  "assignments.md",
  "version-control.md",
  "../shared/history-rules.md",
  "asking.md",
  "skills.md",
]

const TEXTS: Readonly<Record<PiFamily, Readonly<Record<string, string>>>> = {
  "kimi-k3.1": {
    "asking.md": kimiAsking,
    "assignments.md": kimiAssignments,
    "context.md": kimiContext,
    "delegating.md": kimiDelegating,
    "dispatch.md": kimiDispatch,
    "evidence-and-steering.md": kimiEvidenceAndSteering,
    "identity.md": kimiIdentity,
    "recover-work.md": kimiRecoverWork,
    "routing.md": kimiRouting,
    "skills.md": kimiSkills,
    "task-list.md": kimiTaskList,
    "user-messages.md": kimiUserMessages,
    "version-control.md": kimiVersionControl,
    "workflows.md": kimiWorkflows,
    "../shared/precedence.md": kimiPrecedence,
    "../shared/writing.md": kimiWriting,
    "../shared/records.md": kimiRecords,
    "../shared/search.md": kimiSearch,
    "../shared/history-rules.md": kimiHistoryRules,
  },
  "gpt-6": {
    "asking.md": gptAsking,
    "assignments.md": gptAssignments,
    "context.md": gptContext,
    "delegating.md": gptDelegating,
    "dispatch.md": gptDispatch,
    "evidence-and-steering.md": gptEvidenceAndSteering,
    "identity.md": gptIdentity,
    "recover-work.md": gptRecoverWork,
    "routing.md": gptRouting,
    "skills.md": gptSkills,
    "task-list.md": gptTaskList,
    "user-messages.md": gptUserMessages,
    "version-control.md": gptVersionControl,
    "workflows.md": gptWorkflows,
    "../shared/precedence.md": gptPrecedence,
    "../shared/writing.md": gptWriting,
    "../shared/records.md": gptRecords,
    "../shared/search.md": gptSearch,
    "../shared/history-rules.md": gptHistoryRules,
  },
  "gpt-6.2": {
    "asking.md": gpt62Asking,
    "assignments.md": gpt62Assignments,
    "context.md": gpt62Context,
    "delegating.md": gpt62Delegating,
    "dispatch.md": gpt62Dispatch,
    "evidence-and-steering.md": gpt62EvidenceAndSteering,
    "identity.md": gpt62Identity,
    "recover-work.md": gpt62RecoverWork,
    "routing.md": gpt62Routing,
    "skills.md": gpt62Skills,
    "task-list.md": gpt62TaskList,
    "user-messages.md": gpt62UserMessages,
    "version-control.md": gpt62VersionControl,
    "workflows.md": gpt62Workflows,
    "../shared/precedence.md": gpt62Precedence,
    "../shared/writing.md": gpt62Writing,
    "../shared/records.md": gpt62Records,
    "../shared/search.md": gpt62Search,
    "../shared/history-rules.md": gpt62HistoryRules,
  },
  "minimax-m4": {
    "asking.md": minimaxAsking,
    "assignments.md": minimaxAssignments,
    "context.md": minimaxContext,
    "delegating.md": minimaxDelegating,
    "dispatch.md": minimaxDispatch,
    "evidence-and-steering.md": minimaxEvidenceAndSteering,
    "identity.md": minimaxIdentity,
    "recover-work.md": minimaxRecoverWork,
    "routing.md": minimaxRouting,
    "skills.md": minimaxSkills,
    "task-list.md": minimaxTaskList,
    "user-messages.md": minimaxUserMessages,
    "version-control.md": minimaxVersionControl,
    "workflows.md": minimaxWorkflows,
    "../shared/precedence.md": minimaxPrecedence,
    "../shared/writing.md": minimaxWriting,
    "../shared/records.md": minimaxRecords,
    "../shared/search.md": minimaxSearch,
    "../shared/history-rules.md": minimaxHistoryRules,
  },
  "glm-5.4": {
    "asking.md": glmAsking,
    "assignments.md": glmAssignments,
    "context.md": glmContext,
    "delegating.md": glmDelegating,
    "dispatch.md": glmDispatch,
    "evidence-and-steering.md": glmEvidenceAndSteering,
    "identity.md": glmIdentity,
    "recover-work.md": glmRecoverWork,
    "routing.md": glmRouting,
    "skills.md": glmSkills,
    "task-list.md": glmTaskList,
    "user-messages.md": glmUserMessages,
    "version-control.md": glmVersionControl,
    "workflows.md": glmWorkflows,
    "../shared/precedence.md": glmPrecedence,
    "../shared/writing.md": glmWriting,
    "../shared/records.md": glmRecords,
    "../shared/search.md": glmSearch,
    "../shared/history-rules.md": glmHistoryRules,
  },
}

/**
 * Renders the selected family’s source section for a host: the maintainers' notes removed. Pi and
 * Codex build their root text from these sections; the root has no skill router, since it learns
 * the skills from the host's skill list.
 */
export const rootSection = (family: PiFamily, file: string): string =>
  stripCitations(TEXTS[family][file] ?? "").trim()

/**
 * Joins rendered root sections, one for each entry of `files` in order, as the root prompt is
 * joined: a blank line between sections, except that the history rules continue the bullet list of
 * the version-control rules before them and so follow it on the next line.
 */
export const joinRootSections = (
  files: ReadonlyArray<string>,
  sections: ReadonlyArray<string>,
): string =>
  sections.reduce(
    (text, section, at) =>
      at === 0
        ? section
        : `${text}${files[at] === "../shared/history-rules.md" ? "\n" : "\n\n"}${section}`,
    "",
  )

const promptOf = (family: PiFamily): string =>
  joinRootSections(
    PI_ROOT_SECTIONS,
    PI_ROOT_SECTIONS.map((file) => rootSection(family, file)),
  )

/**
 * The root prompt of each family, with the `${HOLYAGENT_PI_ROOT}` placeholder
 * ({@link PI_ROOT_PLACEHOLDER}) unfilled, which the extension fills with the package folder: the
 * text of {@link PI_ROOT_SECTIONS} with the maintainers' notes removed, joined as the Claude root
 * agent joins them.
 */
export const PI_ROOT_PROMPTS: Readonly<Record<PiFamily, string>> = {
  "kimi-k3.1": promptOf("kimi-k3.1"),
  "gpt-6": promptOf("gpt-6"),
  "gpt-6.2": promptOf("gpt-6.2"),
  "minimax-m4": promptOf("minimax-m4"),
  "glm-5.4": promptOf("glm-5.4"),
}

/** The root prompt for the Kimi family, the Pi package's default family. */
export const PI_ROOT_PROMPT: string = PI_ROOT_PROMPTS["kimi-k3.1"]
