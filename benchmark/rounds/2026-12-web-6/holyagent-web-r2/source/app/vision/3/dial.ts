import { DAY_END, DAY_START } from "../../tide/data"

// The dial: the waking hours run clockwise once around, with a small dark gap for the night.

const NIGHT = 14
const TURN = 360 - NIGHT
const DAY = DAY_END - DAY_START

/** The angle of a minute of the day on a dial that has not been turned, clockwise from the top. */
export const angleOf = (minute: number) =>
  NIGHT / 2 + ((Math.min(DAY_END, Math.max(DAY_START, minute)) - DAY_START) / DAY) * TURN

/** How many degrees a length of time takes. */
export const sweepOf = (minutes: number) => (minutes / DAY) * TURN

/** An angle between 0 and 360. */
const wrap = (angle: number) => ((angle % 360) + 360) % 360

/** The minute under an angle of the unturned dial; the night gap gives the closer end of the day. */
export const minuteOf = (angle: number) => {
  const turned = wrap(angle)
  if (turned < NIGHT / 2) return DAY_START
  if (turned > 360 - NIGHT / 2) return DAY_END
  return DAY_START + ((turned - NIGHT / 2) / TURN) * DAY
}

/** The turn from one angle to another that goes the shorter way round. */
export const shorterWay = (from: number, to: number) => {
  const difference = wrap(to - from)
  return difference > 180 ? difference - 360 : difference
}
