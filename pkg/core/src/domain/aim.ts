import type { Assignment } from "./assignment.ts"

const AIM = /^Time aim: about (\d+) /m

/**
 * `objective` with the time aim as its last paragraph. It is kept there because every version of
 * HolyAgent reads an objective, and an older one refuses a record with a field it does not know.
 */
export const withAim = (objective: string, minutes: number | undefined): string =>
  minutes === undefined
    ? objective
    : `${objective.trimEnd()}\n\nTime aim: about ${minutes} ${minutes === 1 ? "minute" : "minutes"}. If it takes longer, do not rush or skip checks: report what is done and what is left.`

/** A brief as it is read now: one with a time aim says what time it is, as an agent has no clock. */
export const briefNow = (brief: string): string =>
  AIM.test(brief)
    ? `${brief.trimEnd()}\nIt is now ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC.`
    : brief.trimEnd()

/** How long the work on an Assignment with a time aim took, beside the aim. */
export const timeTaken = ({
  objective,
  specialist,
}: Pick<Assignment, "objective" | "specialist">): string | undefined => {
  const aim = AIM.exec(objective)?.[1]
  if (aim === undefined || specialist?.finishedAt === undefined) return undefined
  const spent = Date.parse(specialist.finishedAt) - Date.parse(specialist.startedAt)
  return `${Math.floor((spent + 30_000) / 60_000)} min, aim ${aim} min`
}
