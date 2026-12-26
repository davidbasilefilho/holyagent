import { DAY_LENGTH, DAY_START, type ScheduledTask } from "../../tide/model"
import { sizeOf } from "./pebble"

// The stream in pixels: an hour is HOUR tall, and the middle of the water sways around MIDDLE.

export const HOUR = 108
export const WATER = 96
export const STREAM_WIDTH = 200
export const LENGTH = (DAY_LENGTH / 60) * HOUR
const MIDDLE = 122
const SWAY = 28
const BEND = 210

export const yOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR
export const minutesAt = (y: number) => DAY_START + (y / HOUR) * 60

/** The middle of the water at a time of day. */
export const xOf = (minutes: number) =>
  Math.round((MIDDLE + SWAY * Math.sin((minutes / BEND) * Math.PI)) * 10) / 10

/** The course of the water between two times of the day. */
export const coursePath = (from: number, to: number) => {
  const steps = Math.max(2, Math.ceil((to - from) / 10))
  return Array.from({ length: steps + 1 }, (_, index) => {
    const minutes = from + ((to - from) * index) / steps
    return `${index === 0 ? "M" : "L"} ${xOf(minutes)} ${Math.round(yOf(minutes) * 10) / 10}`
  }).join(" ")
}

/** Where each pebble lies: on the course of the water, side by side where they would touch. */
export const layPebbles = (tasks: ReadonlyArray<ScheduledTask>) => {
  const middle = (task: ScheduledTask) => task.start + task.minutes / 2
  const touches = (a: ScheduledTask | undefined, b: ScheduledTask | undefined) =>
    a !== undefined &&
    b !== undefined &&
    yOf(middle(b)) - yOf(middle(a)) < (sizeOf(a.minutes) + sizeOf(b.minutes)) / 2 - 2
  return tasks.map((task, index) => {
    const crowded = touches(tasks[index - 1], task) || touches(task, tasks[index + 1])
    const size = sizeOf(task.minutes)
    const aside = crowded ? (index % 2 === 0 ? -1 : 1) * 20 : 0
    return { task, size, x: xOf(middle(task)) + aside, y: yOf(middle(task)) }
  })
}
