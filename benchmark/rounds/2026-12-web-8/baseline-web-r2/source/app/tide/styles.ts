/** A CSS module: the shared parts look their class names up in the vision's own. */
export type Styles = Readonly<Record<string, string>>

/** Joins the class names that apply. */
export const cx = (...names: ReadonlyArray<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ")
