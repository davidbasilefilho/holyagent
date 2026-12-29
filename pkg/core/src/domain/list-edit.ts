import { Effect, Schema } from "effect"

import { InvalidDraft } from "./errors.ts"
import { Text } from "./primitives.ts"

/** A place in a list, counted from 1. */
export const Position = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

/** An item to remove: its position counted from 1 (a number) or its exact text (a string). */
export const ItemRef = Schema.Union([Position, Text])

/**
 * The edits to one list of items, applied together. Positions count from 1 and always refer to the
 * list as it was before the edit, so the order of the entries never matters.
 */
export interface ListEdit<A> {
  /** Items appended at the end, in order. */
  readonly add?: ReadonlyArray<A> | undefined
  /** Items dropped, each by position (a number) or by exact text (a string). */
  readonly remove?: ReadonlyArray<number | string> | undefined
  /** Items put in place of the ones at a position. */
  readonly replace?: ReadonlyArray<{ readonly at: number; readonly with: A }> | undefined
}

/** The schema of a {@link ListEdit} whose items follow `item`. */
export const listEdit = <S extends Schema.Top>(item: S) =>
  Schema.Struct({
    add: Schema.optionalKey(Schema.Array(item)),
    remove: Schema.optionalKey(Schema.Array(ItemRef)),
    replace: Schema.optionalKey(Schema.Array(Schema.Struct({ at: Position, with: item }))),
  })

const size = (count: number) => (count === 1 ? "1 item" : `${count} items`)

/**
 * Applies the edit to a list and returns the new one: replacements in place, removals dropped, then
 * additions appended. `what` names the list in the refusals and `keyOf` gives the text an item is
 * removed by. Everything is checked first, so a refused edit changes nothing. It is refused when a
 * position is outside the list, a text matches no item or several, an item is named twice (two
 * removals, two replacements, or one of each), or the result equals the list.
 */
export const applyListEdit = <A>(
  what: string,
  current: ReadonlyArray<A>,
  edit: ListEdit<A>,
  keyOf: (item: A) => string,
) =>
  Effect.gen(function* () {
    const refuse = (message: string) => new InvalidDraft({ message: `${what}: ${message}` })
    const place = (at: number) =>
      at <= current.length
        ? Effect.succeed(at - 1)
        : Effect.fail(
            refuse(
              current.length === 0
                ? `position ${at} is outside the list, which is empty`
                : `position ${at} is outside the list, which has ${size(current.length)}`,
            ),
          )
    const removed: Array<number> = []
    for (const ref of edit.remove ?? []) {
      if (typeof ref === "number") {
        removed.push(yield* place(ref))
        continue
      }
      const matches = current.flatMap((item, index) => (keyOf(item) === ref ? [index] : []))
      if (matches.length === 0) return yield* refuse(`no item reads "${ref}"`)
      if (matches.length > 1)
        return yield* refuse(
          `"${ref}" matches ${matches.length} items (positions ${matches.map((index) => index + 1).join(", ")}); remove them by position`,
        )
      removed.push(matches[0] ?? 0)
    }
    const replaced = new Map<number, { readonly item: A }>()
    for (const { at, with: next } of edit.replace ?? []) {
      const index = yield* place(at)
      if (replaced.has(index)) return yield* refuse(`item ${at} is replaced more than once`)
      replaced.set(index, { item: next })
    }
    const repeated = removed.find((index, order) => removed.indexOf(index) !== order)
    if (repeated !== undefined)
      return yield* refuse(`item ${repeated + 1} is removed more than once`)
    const both = removed.find((index) => replaced.has(index))
    if (both !== undefined)
      return yield* refuse(`item ${both + 1} is both replaced and removed in one edit`)
    const result = [
      ...current.flatMap((item, index) => {
        if (removed.includes(index)) return []
        const swap = replaced.get(index)
        return [swap === undefined ? item : swap.item]
      }),
      ...(edit.add ?? []),
    ]
    if (JSON.stringify(result) === JSON.stringify(current))
      return yield* refuse("the edit changes nothing")
    return result
  })

/**
 * Refuses an input that carries a field which never changes, naming each with its reason. `reasons`
 * maps the field names to why they are fixed; a field the input leaves out is not mentioned.
 */
export const refuseImmutable = (
  given: Readonly<Record<string, unknown>>,
  reasons: Readonly<Record<string, string>>,
) => {
  const touched = Object.keys(reasons).filter((key) => given[key] !== undefined)
  return touched.length === 0
    ? Effect.void
    : Effect.fail(
        new InvalidDraft({
          message: touched.map((key) => `${key} cannot be edited: ${reasons[key]}`).join("; "),
        }),
      )
}

/**
 * The schema fields that let an input carry a fixed field, whatever its value, so that
 * {@link refuseImmutable} can refuse it with its reason instead of a bare unknown-field error.
 */
export const immutableFields = <K extends string>(reasons: Readonly<Record<K, string>>) =>
  Object.fromEntries(
    Object.keys(reasons).map((key) => [key, Schema.optionalKey(Schema.Unknown)]),
  ) as { readonly [Key in K]: Schema.optionalKey<Schema.Unknown> }
