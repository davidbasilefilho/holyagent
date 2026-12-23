// How the planner writes times, lengths and dates.

const pad = (value: number) => String(value).padStart(2, "0")

/** `615` as `10:15`. Midnight at the end of the day is `24:00`. */
export const clock = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes % 60))}`

export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** The same span for speech: `10:15 to 11:00`. */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** `75` as `1 h 15 min`. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** `75` as `1:15`, for tables. */
export const hours = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

/** Seconds as `42:08`; past the plan it counts up, as `+2:10`. */
export const countdown = (seconds: number) => {
  const whole = Math.abs(Math.ceil(seconds))
  const text = `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
  return seconds < 0 ? `+${text}` : text
}

const utc = (iso: string) => new Date(`${iso}T12:00:00Z`)

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(date)

export interface DateParts {
  readonly weekday: string
  readonly day: string
  readonly month: string
  readonly year: string
}

export const dateParts = (iso: string): DateParts => {
  const date = utc(iso)
  return {
    weekday: format(date, { weekday: "long" }),
    day: format(date, { day: "numeric" }),
    month: format(date, { month: "long" }),
    year: format(date, { year: "numeric" }),
  }
}

/** The seven dates of the Monday to Sunday before the week `iso` is in. */
export const lastWeek = (iso: string): ReadonlyArray<DateParts> => {
  const date = utc(iso)
  const monday = date.getTime() - (((date.getUTCDay() + 6) % 7) + 7) * 86_400_000
  return [0, 1, 2, 3, 4, 5, 6].map((index) =>
    dateParts(new Date(monday + index * 86_400_000).toISOString().slice(0, 10)),
  )
}

/** `14 to 20 December`, or `28 December to 3 January`. */
export const rangeName = (days: ReadonlyArray<DateParts>) => {
  const first = days[0]
  const last = days.at(-1)
  if (first === undefined || last === undefined) return ""
  return first.month === last.month
    ? `${first.day} to ${last.day} ${last.month}`
    : `${first.day} ${first.month} to ${last.day} ${last.month}`
}
