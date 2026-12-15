import { DAY_END, DAY_START } from "../../../lib/tide"
import type { TagId } from "../../../lib/tide"
import s from "./poster.module.css"

/** Flat color block per tag. */
export const TAG_CLASS: Readonly<Record<TagId, string>> = {
  deep: s.tagDeep ?? "",
  meet: s.tagMeet ?? "",
  admin: s.tagAdmin ?? "",
  learn: s.tagLearn ?? "",
  life: s.tagLife ?? "",
}

/** Short uppercase codes printed on the poster. */
export const TAG_CODE: Readonly<Record<TagId, string>> = {
  deep: "DEEP",
  meet: "MEET",
  admin: "ADMIN",
  learn: "LEARN",
  life: "LIFE",
}

/** The hour rows of the day: 6 to 23. */
export const HOURS: readonly number[] = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, i) => DAY_START / 60 + i,
)

export const pad2 = (n: number) => String(n).padStart(2, "0")

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}
