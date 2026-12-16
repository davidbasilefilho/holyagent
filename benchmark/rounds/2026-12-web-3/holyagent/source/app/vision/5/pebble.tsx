"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"

import { categoryLabel, formatDuration, formatTimer, type Task } from "../../tide/data"
import { useFocusProgress } from "../../tide/use-tide"
import { usePebble } from "./context"
import { CATEGORY_ICON, CATEGORY_TONE, PEBBLE_HINT_ID, formatRange, hashId } from "./meta"
import { Tip } from "./tip"

import styles from "./pebble.module.css"
import tones from "./tones.module.css"
import ui from "./ui.module.css"

/** The gesture handlers the Today pane shares with every pebble. */
export interface PebbleDrag {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>, task: Task) => void
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
  onPickUp: (task: Task) => void
  onOpen: (task: Task, origin: HTMLElement) => void
}

export type PebbleLayout = "stream" | "pile"

function sizeOf(minutes: number): "xs" | "sm" | "md" | "lg" {
  if (minutes <= 15) return "xs"
  if (minutes <= 30) return "sm"
  if (minutes <= 45) return "md"
  return "lg"
}

function look(task: Task): string {
  const hash = hashId(task.id)
  return `${tones[CATEGORY_TONE[task.category]]} ${styles[`shape${hash % 4}`]}`
}

function tiltOf(task: Task): string {
  return `${((hashId(task.id) >> 4) % 5) - 2}deg`
}

export interface PebbleProps {
  readonly task: Task
  readonly layout: PebbleLayout
  readonly drag: PebbleDrag
  /** Dimmed while a copy of it is being dragged or carried. */
  readonly lifted: boolean
}

/** One task as a pebble: a checkbox, the title and times, the focus button and a menu. */
export function Pebble({ task, layout, drag, lifted }: PebbleProps) {
  const api = usePebble()
  const { timer } = api.tide
  const progress = useFocusProgress(task, timer)
  const [pressed, setPressed] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)

  const Icon = CATEGORY_ICON[task.category]
  const active = timer.taskId === task.id && timer.status !== "idle"
  const running = active && timer.status === "running"
  const size = sizeOf(task.minutes)
  const anim = api.flash?.id === task.id ? api.flash.kind : null
  const clock =
    progress.overMs > 0 ? `+${formatTimer(progress.overMs)}` : formatTimer(progress.remainingMs)
  const place = task.start === null ? null : formatRange(task.start, task.minutes)
  // A pebble too short for a second line keeps its countdown beside the buttons.
  const clockInline = active && (layout === "pile" || size === "md" || size === "lg")
  const status = running ? "focusing now" : active ? "focus paused" : ""

  const startLabel = running
    ? `Pause focus on ${task.title}`
    : active
      ? `Resume focus on ${task.title}`
      : `Start focus on ${task.title}`

  function toggleFocus() {
    if (running) api.pauseFocus()
    else if (active) api.resumeFocus()
    else api.startFocus(task)
  }

  return (
    <div
      className={`${styles.pebble} ${look(task)}`}
      data-layout={layout}
      data-size={size}
      data-done={task.done || undefined}
      data-active={active || undefined}
      data-running={running || undefined}
      data-lifted={lifted || undefined}
      data-pressed={pressed || undefined}
      data-anim={anim ?? undefined}
      style={{ "--level": progress.fraction, "--tilt": tiltOf(task) } as CSSProperties}
      onPointerDown={(event) => {
        if (!(event.target as HTMLElement).closest("[data-nodrag]")) setPressed(true)
        drag.onPointerDown(event, task)
      }}
      onPointerMove={drag.onPointerMove}
      onPointerUp={(event) => {
        setPressed(false)
        drag.onPointerUp(event)
      }}
      onPointerCancel={(event) => {
        setPressed(false)
        drag.onPointerCancel(event)
      }}
      onPointerLeave={() => setPressed(false)}
      onContextMenu={(event) => {
        if (pressed) event.preventDefault()
      }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && anim !== null) api.setFlash(null)
      }}
    >
      <div className={styles.clip} aria-hidden="true">
        <div className={styles.water} data-empty={progress.fraction === 0 || undefined}>
          <div className={styles.wave} />
        </div>
      </div>
      <div className={styles.content}>
        <Checkbox.Root
          className={styles.check}
          data-nodrag=""
          checked={task.done}
          onCheckedChange={() => api.toggleDone(task)}
          aria-label={`Done: ${task.title}`}
        >
          <Checkbox.Indicator className={styles.checkMark}>
            <IconCheck size={16} stroke={3.2} aria-hidden="true" />
          </Checkbox.Indicator>
        </Checkbox.Root>

        <button
          type="button"
          id={`pebble-${task.id}`}
          className={styles.body}
          aria-describedby={PEBBLE_HINT_ID}
          onClick={(event) => drag.onOpen(task, event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === " ") {
              event.preventDefault()
              drag.onPickUp(task)
            }
          }}
          onKeyUp={(event) => {
            if (event.key === " ") event.preventDefault()
          }}
        >
          <span className={styles.title}>{task.title}</span>
          <span className={styles.meta}>
            <Icon className={styles.metaIcon} size={16} stroke={2.2} aria-hidden="true" />
            {place === null ? null : <span>{place}</span>}
            <span>{formatDuration(task.minutes)}</span>
          </span>
          {clockInline ? (
            <span className={styles.clockLine} aria-hidden="true">
              {clock}
            </span>
          ) : null}
          {task.notes !== "" && size === "lg" && layout === "stream" && !active ? (
            <span className={styles.notes}>{task.notes}</span>
          ) : null}
          <span className={ui.sr}>
            , {categoryLabel(task.category)}
            {task.done ? ", done" : ""}
            {status === "" ? "" : `, ${status}`}
          </span>
        </button>

        <div className={styles.actions}>
          {active && !clockInline ? (
            <span className={styles.clock} aria-hidden="true">
              {clock}
            </span>
          ) : null}

          {layout === "stream" || active ? (
            <Tip label={startLabel}>
              <button
                type="button"
                className={styles.action}
                data-nodrag=""
                aria-label={startLabel}
                onClick={toggleFocus}
              >
                {running ? (
                  <IconPlayerPauseFilled size={16} aria-hidden="true" />
                ) : (
                  <IconPlayerPlayFilled size={16} aria-hidden="true" />
                )}
              </button>
            </Tip>
          ) : null}

          <Menu.Root>
            <Tip label="More actions">
              <Menu.Trigger
                ref={moreRef}
                className={styles.action}
                data-nodrag=""
                aria-label={`More for ${task.title}`}
              >
                <IconDots size={20} aria-hidden="true" />
              </Menu.Trigger>
            </Tip>
            <Menu.Portal container={api.portal}>
              <Menu.Positioner
                className={styles.positioner}
                side="bottom"
                align="end"
                sideOffset={6}
                collisionPadding={8}
              >
                <Menu.Popup className={styles.menu}>
                  <Menu.Item
                    className={styles.item}
                    onClick={() => api.openEditor(task, moreRef.current)}
                  >
                    <IconPencil size={18} aria-hidden="true" /> Edit pebble
                  </Menu.Item>
                  <Menu.Item className={styles.item} onClick={() => drag.onPickUp(task)}>
                    <IconArrowsMove size={18} aria-hidden="true" /> Pick up to move
                  </Menu.Item>
                  {task.start === null ? null : (
                    <Menu.Item className={styles.item} onClick={() => api.unschedule(task)}>
                      <IconArrowBackUp size={18} aria-hidden="true" /> Back to the pile
                    </Menu.Item>
                  )}
                  <Menu.Item className={styles.item} onClick={toggleFocus}>
                    {running ? (
                      <IconPlayerPauseFilled size={18} aria-hidden="true" />
                    ) : (
                      <IconPlayerPlayFilled size={18} aria-hidden="true" />
                    )}
                    {running ? "Pause focus" : active ? "Resume focus" : "Start focus"}
                  </Menu.Item>
                  {active ? (
                    <Menu.Item className={styles.item} onClick={() => api.stopFocus()}>
                      <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop focus
                    </Menu.Item>
                  ) : null}
                  <Menu.Item
                    className={`${styles.item} ${styles.itemDanger}`}
                    onClick={() => api.askRemove(task, moreRef.current)}
                  >
                    <IconTrash size={18} aria-hidden="true" /> Remove pebble
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </div>
    </div>
  )
}

export interface PebbleCloneProps {
  readonly task: Task
  readonly x: number
  readonly y: number
  readonly offX: number
  readonly offY: number
  readonly width: number
  readonly height: number
}

/** The copy that follows the pointer while a pebble is dragged: looks only, nothing to press. */
export function PebbleClone({ task, x, y, offX, offY, width, height }: PebbleCloneProps) {
  const Icon = CATEGORY_ICON[task.category]
  return (
    <div
      className={`${styles.pebble} ${styles.clone} ${look(task)}`}
      data-size={sizeOf(task.minutes)}
      data-layout="clone"
      aria-hidden="true"
      style={
        {
          width,
          height,
          transform: `translate3d(${x - offX}px, ${y - offY}px, 0) rotate(-2deg) scale(1.04)`,
          transformOrigin: `${offX}px ${offY}px`,
        } as CSSProperties
      }
    >
      <div className={styles.content}>
        <span className={styles.check} />
        <span className={styles.body}>
          <span className={styles.title}>{task.title}</span>
          <span className={styles.meta}>
            <Icon className={styles.metaIcon} size={16} stroke={2.2} aria-hidden="true" />
            <span>{formatDuration(task.minutes)}</span>
          </span>
        </span>
      </div>
    </div>
  )
}
