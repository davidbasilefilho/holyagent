import { readdir, readFile, stat } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Effect, Option, Schema } from "effect"

import { t3DispatchedTask } from "../domain/t3.ts"
import { agyT3Profiles } from "../setup/agy-folders.ts"
import type { Env } from "../setup/environment.ts"
import { hasEvidence } from "../state/artifacts.ts"
import { MAX_TRANSCRIPT_BYTES } from "./claude-agent.ts"

/** The fields of a line of an `agy` transcript that a report is read from. */
const Step = Schema.Struct({
  step_index: Schema.optionalKey(Schema.Int),
  type: Schema.Literals(["PLANNER_RESPONSE", "USER_INPUT"]),
  content: Schema.optionalKey(Schema.String),
  created_at: Schema.optionalKey(Schema.String),
  tool_calls: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  /** The fields `agy` cut in this file, which `transcript_full.jsonl` beside it holds whole. */
  truncated_fields: Schema.optionalKey(Schema.Array(Schema.String)),
})
type Step = typeof Step.Type

const decodeStep = Schema.decodeUnknownOption(Schema.fromJsonString(Step))

/** The messages of a transcript, from the user and from the agent; every other step is left out. */
const readSteps = (path: string) =>
  Effect.tryPromise(() => readFile(path, "utf8")).pipe(
    Effect.map((text) => text.split("\n").flatMap((line) => Option.toArray(decodeStep(line)))),
  )

/** Whether the step is a message of the agent that ends its turn, as it calls no tool. */
const isAnswer = (step: Step | undefined): step is Step & { readonly content: string } =>
  step?.type === "PLANNER_RESPONSE" &&
  step.content !== undefined &&
  (step.tool_calls ?? []).length === 0

/** The whole text of an answer; the cut one when the full transcript cannot be read. */
const wholeText = (path: string, answer: Step & { readonly content: string }) =>
  answer.truncated_fields?.includes("content") === true
    ? readSteps(join(dirname(path), "transcript_full.jsonl")).pipe(
        Effect.map(
          (steps) =>
            steps.find(({ step_index }) => step_index === answer.step_index)?.content ??
            answer.content,
        ),
        Effect.orElseSucceed(() => answer.content),
      )
    : Effect.succeed(answer.content)

/** The last answer in a transcript of `agy`; undefined when it holds none. */
export const lastAgyAnswer = (path: string) =>
  Effect.gen(function* () {
    const answer = (yield* readSteps(path)).findLast(isAnswer)
    return answer === undefined ? undefined : yield* wholeText(path, answer)
  })

/**
 * The report in one transcript, when its first message handed the thread the Assignment at `since`
 * or later and the agent is not working now. The last answer with an `evidence:` block comes before
 * a later one without, which answers something the user wrote there afterwards.
 */
const reportIn = (path: string, assignmentId: string, since: number) =>
  Effect.gen(function* () {
    const file = yield* Effect.tryPromise(() => stat(path))
    if (!file.isFile() || file.size > MAX_TRANSCRIPT_BYTES || file.mtimeMs < since) return undefined
    const steps = yield* readSteps(path)
    const opening = steps.find(({ type }) => type === "USER_INPUT")
    if (
      t3DispatchedTask(opening?.content ?? "")?.assignmentId !== assignmentId ||
      !(Date.parse(opening?.created_at ?? "") >= since) ||
      !isAnswer(steps.at(-1))
    )
      return undefined
    const answers = yield* Effect.forEach(steps.filter(isAnswer), (answer) =>
      wholeText(path, answer),
    )
    return answers.findLast(hasEvidence) ?? answers.at(-1)
  }).pipe(Effect.orElseSucceed(() => undefined))

/**
 * The final report of the `agy` thread T3 Code opened for an Assignment started at `startedAt`,
 * read from the conversations T3 Code keeps for its Antigravity accounts. It serves a thread that
 * saved no report, because the account has no HolyAgent plugin or an older one without the Stop
 * hook. Undefined when there is no such thread or it has not finished; it never fails.
 */
export const agyThreadReport = (
  env: Env,
  assignmentId: string,
  startedAt: string,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    // `agy` may write its times in whole seconds.
    const since = Math.floor(Date.parse(startedAt) / 1000) * 1000
    for (const profile of yield* agyT3Profiles(env)) {
      const brain = join(profile, "antigravity-acp", "brain")
      const conversations = yield* Effect.tryPromise(() => readdir(brain)).pipe(
        Effect.orElseSucceed((): ReadonlyArray<string> => []),
      )
      const reports = yield* Effect.forEach(
        conversations,
        (name) =>
          reportIn(
            join(brain, name, ".system_generated", "logs", "transcript.jsonl"),
            assignmentId,
            since,
          ),
        { concurrency: 16 },
      )
      const report = reports.find((text) => text !== undefined)
      if (report !== undefined) return report
    }
    return undefined
  }).pipe(Effect.orElseSucceed(() => undefined))
