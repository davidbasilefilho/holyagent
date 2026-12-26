"use client"

import { IconCheck, IconCircleDashed } from "@tabler/icons-react"
import { useState } from "react"

import {
  CATEGORY_IDS,
  CATEGORY_NAMES,
  summarize,
  type Summary,
  WEEK_RANGE,
  type WeekDay,
  weekOf,
} from "../../tide/data"
import { CATEGORY_ICONS } from "../../tide/parts"
import type { Tide } from "../../tide/store"
import { length, span } from "../../tide/time"

import s from "./nocturne.module.css"

const Ring = ({ day }: { readonly day: WeekDay & Summary }) => {
  const parts = CATEGORY_IDS.map((id) => {
    const { focused } = summarize(day.tasks.filter((task) => task.category === id))
    return { id, share: day.planned === 0 ? 0 : focused / Math.max(day.planned, day.focused) }
  })
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <mask
          id={`reveal-${day.id}`}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="200"
          height="200"
        >
          <circle
            className={s.weekReveal}
            cx="100"
            cy="100"
            r="82"
            pathLength="1"
            transform="rotate(-90 100 100)"
          />
        </mask>
      </defs>
      <circle className={s.weekTrack} cx="100" cy="100" r="82" />
      <g mask={`url(#reveal-${day.id})`}>
        {parts.map(({ id, share }, index) => {
          const before = parts.slice(0, index).reduce((sum, part) => sum + part.share, 0)
          return (
            <circle
              key={id}
              className={s.weekPart}
              data-category={id}
              cx="100"
              cy="100"
              r="82"
              pathLength="1"
              strokeDasharray={`${Math.max(0, share - 0.006)} 2`}
              transform={`rotate(${before * 360 - 90} 100 100)`}
            />
          )
        })}
      </g>
    </svg>
  )
}

/** The weekly review: seven rings, each filled to the share of its plan that was focused. */
export const WeekRings = ({ tide }: { readonly tide: Tide }) => {
  const [openId, setOpenId] = useState("today")
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const total = summarize(days.flatMap((day) => day.tasks))
  const open = days.find((day) => day.id === openId)
  return (
    <div className={s.week}>
      <div className={s.weekHead}>
        <h2>{WEEK_RANGE}</h2>
        <p>
          {length(total.focused)} focused of {length(total.planned)} planned, {total.done} of{" "}
          {total.count} tasks done
        </p>
      </div>
      <ul className={s.weekRow}>
        {days.map((day) => (
          <li key={day.id}>
            <button
              type="button"
              className={s.weekDay}
              aria-expanded={openId === day.id}
              aria-controls="day-detail"
              onClick={() => setOpenId(day.id)}
            >
              <span className={s.weekRing}>
                <Ring day={day} />
                <span className={s.weekShare}>
                  {Math.round(day.share * 100)}
                  <small>%</small>
                </span>
              </span>
              <span className={s.weekName}>
                {day.short} {day.date}
              </span>
              <span className={s.weekHours}>
                {length(day.focused)}
                <span> of {length(day.planned)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open !== undefined && (
        <section key={open.id} id="day-detail" className={s.weekDetail} aria-labelledby="day-name">
          <div>
            <h3 id="day-name">
              {open.name} {open.date}
            </h3>
            <p>
              {length(open.focused)} of {length(open.planned)} focused, {open.done} of {open.count}{" "}
              tasks done
            </p>
          </div>
          <ul>
            {open.tasks.map((task) => {
              const Icon = CATEGORY_ICONS[task.category]
              return (
                <li key={task.id} data-category={task.category}>
                  <span className={s.tone}>
                    <Icon aria-hidden="true" size={18} />
                  </span>
                  <span className={s.weekTask}>
                    <span>{task.title}</span>
                    <small>
                      {CATEGORY_NAMES[task.category]}, {span(task.start ?? 0, task.minutes)}
                    </small>
                  </span>
                  <span className={s.weekFocused}>
                    {length(Math.floor(task.focused / 60))}
                    <small>
                      {task.done ? (
                        <IconCheck aria-hidden="true" size={14} />
                      ) : (
                        <IconCircleDashed aria-hidden="true" size={14} />
                      )}
                      {task.done ? "Done" : "Open"}
                    </small>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
