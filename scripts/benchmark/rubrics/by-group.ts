/**
 * How a `*-v2` rubric prints for the judge prompt: the same 0, 500 and 1000 anchors as the type's
 * `*-v1` rubric, but grouped under the five groups a person scores, because the judge gives one
 * score for each group and not one for each criterion. The anchors of a criterion say what to weigh
 * in its group; they are not scored on their own.
 *
 * The groups come in as an argument: `scores.ts` owns them and imports the type registry, which
 * imports every rubric, so a rubric that imported `scores.ts` would load in a cycle.
 */
import type { RubricGroup } from "../types/contract.ts"
import { DEFECT_GUIDE, MAX_SCORE } from "./web-v1.ts"
import type { Criterion } from "./web-v1.ts"

/** What differs between the types' `*-v2` rubrics: the version, the scale words and the criteria. */
export interface GroupRubricSource {
  readonly version: string
  readonly scaleAnchors: Readonly<Record<0 | 500 | 1000, string>>
  readonly criteria: ReadonlyArray<Criterion>
  /** A paragraph printed under a group's heading, by group id, for what the group's judge checks. */
  readonly groupNotes?: Readonly<Record<string, string>>
  /** The paragraph after the scale anchors, where a rubric words the whole scale itself. */
  readonly defectGuide?: string
}

/**
 * The rubric as the judge prompt prints it: the scale anchors, then each group with the criteria it
 * spans and each criterion's three anchors. A group lists only the criteria of `rubric` it names.
 */
export const renderGroupRubric = (rubric: GroupRubricSource, groups: ReadonlyArray<RubricGroup>) =>
  [
    `Rubric ${rubric.version}. Every group is scored per vision as one integer from 0 to ${MAX_SCORE}, on the criteria it spans.`,
    "",
    "Scale anchors for every criterion of a group:",
    "",
    `- 0: ${rubric.scaleAnchors[0]}`,
    `- 500: ${rubric.scaleAnchors[500]}`,
    `- 1000: ${rubric.scaleAnchors[1000]}`,
    "",
    rubric.defectGuide ?? DEFECT_GUIDE,
    "",
    "A group's score is one number for the whole group: weigh each criterion in it against its anchors, and let the defects you found on any of them pull it down. The run's mean counts a group once for each criterion it spans.",
    "",
    ...groups.flatMap((group) => {
      const spanned = group.criteria.flatMap((id) =>
        rubric.criteria.filter((criterion) => criterion.id === id),
      )
      const note = rubric.groupNotes?.[group.id]
      return [
        `### ${group.id} (${group.label}): ${spanned.length} criteria`,
        "",
        ...(note === undefined ? [] : [note, ""]),
        ...spanned.flatMap((criterion) => [
          `#### ${criterion.id} (${criterion.label})`,
          "",
          `- 0: ${criterion.anchors[0]}`,
          `- 500: ${criterion.anchors[500]}`,
          `- 1000: ${criterion.anchors[1000]}`,
          "",
        ]),
      ]
    }),
  ]
    .join("\n")
    .trimEnd()
