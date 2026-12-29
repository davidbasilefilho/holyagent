/** Narrows an unknown search parameter to one of the allowed values, or to the fallback. */
export const oneOf = <const T extends string>(
  value: unknown,
  allowed: ReadonlyArray<T>,
  fallback: T,
): T => allowed.find((candidate) => candidate === value) ?? fallback

/**
 * Narrows an unknown search parameter to one of the allowed numbers; the router may hand it over as
 * a string or a number.
 */
export const oneOfNumber = (
  value: unknown,
  allowed: ReadonlyArray<number>,
  fallback: number,
): number => allowed.find((candidate) => candidate === Number(value)) ?? fallback

/** Narrows an unknown search parameter to a string, or to the fallback. */
export const text = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.length > 0 ? value : fallback
