import type { Assignment } from "./assignment.ts"

const AIM = /^Time aim: about (\d+) /m
const MINUTE = 60_000

/** How many finished Assignments an aim needs: with fewer, one odd one would decide it. */
const ENOUGH = 5
/** How many of the last ones count, as older work ran on other models and with other rules. */
const RECENT = 20

/** A length of time in whole minutes. */
export const inMinutes = (spent: number): number => Math.floor((spent + MINUTE / 2) / MINUTE)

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
  return `${inMinutes(spent)} min, aim ${aim} min`
}

/**
 * The time aim an Assignment starts with, and its objective with it. One that its objective has
 * stays. Otherwise it is a quarter above the middle time that specialists took for the last work of
 * the same role task: the middle one, as a computer that slept makes some times very long. Work
 * that failed or was stopped says nothing about how long it takes. Undefined with too little to go
 * by.
 */
export const aimFor = (
  assignments: ReadonlyArray<Assignment>,
  { objective, roleTask }: Pick<Assignment, "objective" | "roleTask">,
): { readonly objective: string; readonly said: string } | undefined => {
  const given = AIM.exec(objective)?.[1]
  if (given !== undefined) return { objective, said: `${given} min, as the Assignment says` }
  const spent = assignments
    .flatMap((row) => {
      const { specialist } = row
      if (row.roleTask !== roleTask || row.state !== "Succeeded") return []
      if (specialist?.finishedAt === undefined || specialist.direct === true) return []
      const end = Date.parse(specialist.finishedAt)
      const took = end - Date.parse(specialist.startedAt)
      return took < 0 ? [] : [{ end, took }]
    })
    .toSorted((a, b) => b.end - a.end || b.took - a.took)
    .slice(0, RECENT)
    .map(({ took }) => took)
    .toSorted((a, b) => a - b)
  const middle = spent[Math.floor(spent.length / 2)]
  if (middle === undefined || spent.length < ENOUGH) return undefined
  const minutes = Math.max(1, Math.ceil((middle * 5) / (4 * MINUTE)))
  return {
    objective: withAim(objective, minutes),
    said: `${minutes} min, as the last ${spent.length} finished ${roleTask} took about ${Math.max(1, inMinutes(middle))} min`,
  }
}
