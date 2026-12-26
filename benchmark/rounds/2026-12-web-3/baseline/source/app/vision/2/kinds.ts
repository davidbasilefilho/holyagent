import type { TagId } from "../../../lib/tide"

/** Each kind of task keeps one colour on the dial; it is always shown next to its name. */
export const TAG_COLOR: Readonly<Record<TagId, string>> = {
  deep: "#5ED6C3",
  meet: "#FF9C8A",
  admin: "#F2C66B",
  life: "#B9A4FF",
}

/** The kind's name as it reads inside a sentence. */
export const TAG_WORD: Readonly<Record<TagId, string>> = {
  deep: "deep work",
  meet: "meeting",
  admin: "admin",
  life: "personal",
}
