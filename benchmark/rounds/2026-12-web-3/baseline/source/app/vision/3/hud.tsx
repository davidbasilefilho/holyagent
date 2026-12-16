"use client"

import { Meter } from "@base-ui/react/meter"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { type CSSProperties, useId } from "react"

import {
  findTask,
  formatDuration,
  formatTimer,
  minuteOfDay,
  remainingMs,
  speakTimer,
  TAG_LABEL,
  useNow,
  visuallyHidden,
} from "../../../lib/tide"
import { useQuest } from "./context"
import { KindGlyph } from "./glyphs"
import { dayOfYear, nextQuest, xpTotals } from "./model"
import s from "./quest.module.css"

/** How many cells the energy bar has. */
const SEGMENTS = 20
const XP_CELLS = 12

const pad = (value: number) => String(value).padStart(2, "0")

export function Hud() {
  const { state, startFocus, pause, resume, stop, complete } = useQuest()
  const now = useNow("second")
  const headingId = useId()
  const { timer } = state

  const nowMin = now === null ? null : minuteOfDay(now)
  const timed = findTask(state, timer.taskId)
  const quest = timed ?? nextQuest(state, nowMin)
  const { earned, available } = xpTotals(state.tasks)

  const planMs = quest ? quest.duration * 60_000 : 1
  const left = quest ? remainingMs(quest, timer, now) : 0
  const over = quest !== undefined && left < 0
  const lit = quest && !over ? Math.ceil(Math.min(1, left / planMs) * SEGMENTS) : 0
  const overLit = over ? Math.min(SEGMENTS, Math.ceil((-left / planMs) * SEGMENTS)) : 0
  const status = timer.status
  const xpCells = available === 0 ? 0 : Math.round((earned / available) * XP_CELLS)

  const date = now === null ? null : new Date(now)
  const level = now === null ? null : dayOfYear(now)

  const stateLabel = status === "running" ? (over ? "Over plan" : "Focusing") : status === "paused" ? "Paused" : "Next quest"

  return (
    <header className={s.hud}>
      <div className={s.hudInner}>
        <h1 className={s.level}>
          <span className={s.levelTag}>Level {level ?? "--"}</span>
          <span className={s.levelDate}>
            {date ? (
              <time dateTime={`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`}>
                {date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
              </time>
            ) : (
              "Today"
            )}
          </span>
        </h1>

        <div className={s.xp}>
          <p className={s.xpLine}>
            <span className={s.xpWord} aria-hidden="true">
              XP
            </span>
            <span
              className={s.xpCounter}
              style={{ "--xp": earned } as CSSProperties}
              data-xp={earned}
              aria-hidden="true"
            />
            <span className={s.xpOf} aria-hidden="true">
              /{available}
            </span>
            <span style={visuallyHidden}>
              {earned} of {available} XP earned today
            </span>
          </p>
          <div className={s.xpBar} aria-hidden="true">
            {Array.from({ length: XP_CELLS }, (_, index) => (
              <span key={index} data-on={index < xpCells || undefined} />
            ))}
          </div>
        </div>

        <section
          className={s.energy}
          aria-labelledby={headingId}
          data-status={status}
          data-over={over || undefined}
          data-kind={quest?.tag}
        >
          <h2 id={headingId} className={s.energyHead}>
            <span className={s.energyState}>{stateLabel}</span>
            {quest ? (
              <span className={s.energyQuest}>
                <KindGlyph tag={quest.tag} size={16} className={s.energyGlyph} />
                <span className={s.energyTitle}>{quest.title}</span>
                <span style={visuallyHidden}>, {TAG_LABEL[quest.tag].toLowerCase()}</span>
              </span>
            ) : (
              <span className={s.energyQuest}>
                <span className={s.energyTitle}>No open quests. Add one to start focus.</span>
              </span>
            )}
          </h2>

          <Meter.Root
            className={s.meter}
            value={quest ? Math.min(quest.duration, Math.max(0, left / 60_000)) : 0}
            min={0}
            max={quest?.duration ?? 1}
            getAriaValueText={() =>
              quest
                ? over
                  ? `${speakTimer(left)} over the ${formatDuration(quest.duration)} plan`
                  : `${speakTimer(left)} left of ${formatDuration(quest.duration)}`
                : "No quest"
            }
          >
            <Meter.Label style={visuallyHidden}>Energy left</Meter.Label>
            <Meter.Track className={s.segments}>
              {Array.from({ length: SEGMENTS }, (_, index) => (
                <span
                  key={index}
                  className={s.seg}
                  data-on={index < lit || undefined}
                  data-over={index < overLit || undefined}
                  data-drain={(status === "running" && !over && index === lit) || undefined}
                />
              ))}
            </Meter.Track>
          </Meter.Root>

          <p className={s.digits} aria-hidden="true">
            <span className={s.digitsNum} data-digits="">{quest ? formatTimer(left) : "--:--"}</span>
            <span className={s.digitsUnit}>{over ? "over" : status === "paused" ? "paused" : "left"}</span>
          </p>

          <div className={s.controls}>
            {status === "idle" ? (
              <button
                type="button"
                className={`${s.btn} ${s.btnSun} ${s.hudBtn}`}
                disabled={!quest}
                onClick={() => quest && startFocus(quest.id)}
              >
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
                <span className={s.hudBtnText}>Start focus</span>
              </button>
            ) : (
              <>
                {status === "running" ? (
                  <button type="button" className={`${s.btn} ${s.btnSun} ${s.hudBtn}`} onClick={pause}>
                    <IconPlayerPauseFilled aria-hidden="true" size={18} />
                    <span className={s.hudBtnText}>Pause</span>
                  </button>
                ) : (
                  <button type="button" className={`${s.btn} ${s.btnSun} ${s.hudBtn}`} onClick={resume}>
                    <IconPlayerPlayFilled aria-hidden="true" size={18} />
                    <span className={s.hudBtnText}>Resume</span>
                  </button>
                )}
                <button type="button" className={`${s.btn} ${s.hudBtn}`} onClick={stop}>
                  <IconPlayerStopFilled aria-hidden="true" size={18} />
                  <span className={s.hudBtnText}>Stop</span>
                </button>
                {timed ? (
                  <button
                    type="button"
                    className={`${s.btn} ${s.btnMint} ${s.hudBtn}`}
                    onClick={() => complete(timed.id)}
                  >
                    <IconCheck aria-hidden="true" size={18} stroke={3} />
                    <span className={s.hudBtnText}>Complete</span>
                  </button>
                ) : null}
              </>
            )}
          </div>
        </section>
      </div>
    </header>
  )
}
