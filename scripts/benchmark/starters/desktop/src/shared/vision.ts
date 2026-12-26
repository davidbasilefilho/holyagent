/** The number of design visions the app holds. */
export const VISION_COUNT = 5

/**
 * The vision a launch asks for: `--vision=<n>` or a bare `<n>` argument (`bun run start --vision=3`
 * or `bun run start 3`), else 1. Anything outside 1 to {@link VISION_COUNT} is 1.
 */
export const parseVision = (argv: ReadonlyArray<string>): number => {
  for (const argument of argv.toReversed()) {
    const match = /^(?:--vision=)?(\d)$/.exec(argument)
    const number = Number(match?.[1])
    if (number >= 1 && number <= VISION_COUNT) return number
  }
  return 1
}
