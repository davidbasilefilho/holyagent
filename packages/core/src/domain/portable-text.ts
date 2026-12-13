type Env = Readonly<Record<string, string | undefined>>

/** Characters that continue a path component, so a longer name is not the home directory. */
const BEFORE = String.raw`(?<![\w.~-])`
const AFTER = String.raw`(?![\w-]|\.[\w-])`

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)

/** An absolute home directory with something below its root, else nothing worth replacing. */
const usableHome = (home: string | undefined): string | undefined => {
  const trimmed = (home ?? "").replace(/[\\/]+$/, "")
  const absolute = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(trimmed)
  return absolute && trimmed.length > 1 && !/^[A-Za-z]:$/.test(trimmed) ? trimmed : undefined
}

/**
 * The function that writes the person's home directory (`HOME`, else `USERPROFILE`, of `env`) as
 * `~` in a text, so a local path named in free text that a state record stores carries no user
 * name. Only the whole directory is replaced: a longer name that merely starts with it
 * (`/home/user2`) and a path that contains it (`/mnt/home/user`) stay as they are. A home that is
 * empty, relative or only a root gives the identity function.
 */
export const homeSwapper = (env: Env): ((text: string) => string) => {
  const homes = [env["HOME"], env["USERPROFILE"]].flatMap((home) => {
    const found = usableHome(home)
    return found === undefined ? [] : [found, found.replaceAll("\\", "/")]
  })
  const unique = [...new Set(homes)].toSorted((a, b) => b.length - a.length)
  if (unique.length === 0) return (text) => text
  // A drive letter is not case-sensitive, so the match of a Windows home is not either.
  const flags = unique.some((home) => /^[A-Za-z]:/.test(home)) ? "gi" : "g"
  const pattern = new RegExp(`${BEFORE}(?:${unique.map(escapeRegExp).join("|")})${AFTER}`, flags)
  return (text) => text.replace(pattern, "~")
}

const mapStrings = (value: unknown, swap: (text: string) => string): unknown =>
  typeof value === "string"
    ? swap(value)
    : Array.isArray(value)
      ? value.map((item) => mapStrings(item, swap))
      : typeof value === "object" && value !== null
        ? Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, mapStrings(item, swap)]),
          )
        : value

/** Applies {@link homeSwapper} to every string of a value and leaves the rest as it is. */
export const homeAsTilde = <A>(value: A, env: Env): A => mapStrings(value, homeSwapper(env)) as A

/**
 * Applies {@link homeAsTilde} to the named fields of an input and leaves its other fields, the
 * operational and ownership paths among them, exactly as given.
 */
export const homeAsTildeIn = <A extends object>(
  input: A,
  keys: ReadonlyArray<keyof A>,
  env: Env,
): A => {
  const swap = homeSwapper(env)
  const out = { ...input }
  for (const key of keys)
    if (out[key] !== undefined) out[key] = mapStrings(out[key], swap) as A[typeof key]
  return out
}
