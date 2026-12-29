// Apart from `aot.ts`, which Pi's extension reads on Node.

/** Whether the build named `id` was made by the version of this Bun; no other runs it. */
export const fitsBun = (id: string): boolean => id.startsWith(`${Bun.version}-`)

/**
 * The empty file that says this very Bun has run this very program, or undefined when there is no
 * program. Its name covers the size and the time of both files, so a program that was cut short or
 * written over, or another Bun of the same version (a musl or baseline build, whose programs
 * differ), has none. Only looks at the files, because it runs at every start; damage that keeps the
 * size and the time is for `makeReady` to find.
 */
export const approval = (program: string): string | undefined => {
  const { size, lastModified } = Bun.file(program)
  if (size === 0) return undefined
  const bun = Bun.file(process.execPath)
  const seen = [process.execPath, bun.size, bun.lastModified, size, lastModified]
  return `${program}.${Bun.hash(seen.join("\n")).toString(36)}.ok`
}
