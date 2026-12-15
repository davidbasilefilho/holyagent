"use client"

/** The two lists beside the dial: the Shore of unscheduled tasks and the ordered Agenda. */

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import {
  IconAnchor,
  IconArrowsMove,
  IconCheck,
  IconDots,
  IconGripVertical,
  IconPencil,
  IconPlayerPlay,
  IconTargetArrow,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react"

import { TAG_LABELS, type Task } from "../../_tide/data"
import { taskFocusedSec, type Timer } from "../../_tide/store"
import { formatClock, formatDuration } from "../../_tide/time"
import styles from "./moonpool.module.css"
import { Hint, TagGlyph, tagStyle } from "./ui"

/** What a task row can do. Each one is a button or a menu item with its own name. */
export interface TaskActions {
  readonly select: (id: string) => void
  readonly toggleDone: (id: string) => void
  readonly edit: (id: string) => void
  readonly remove: (id: string) => void
  readonly startFocus: (id: string) => void
  /** Begins the keyboard placement: moves a scheduled task or puts an unscheduled one on the dial. */
  readonly beginMove: (id: string) => void
  readonly unschedule: (id: string) => void
}

function focusedLabel(task: Task, timer: Timer, now: number | null): string | null {
  const minutes = Math.floor(taskFocusedSec(task, timer, now) / 60)
  return minutes > 0 ? `${formatDuration(minutes)} focused` : null
}

function timerWord(task: Task, timer: Timer): string | null {
  if (timer.status === "idle" || timer.taskId !== task.id) return null
  return timer.status === "running" ? "Focusing" : "Paused"
}

/** A round check that fills like a pearl when the task is done. */
function Pearl({ task, onToggle }: { readonly task: Task; readonly onToggle: (id: string) => void }) {
  return (
    <Checkbox.Root
      className={styles.pearl}
      checked={task.done}
      onCheckedChange={() => onToggle(task.id)}
      aria-label={`Done: ${task.title}`}
      data-nodrag=""
    >
      <Checkbox.Indicator className={styles.pearlMark} keepMounted>
        <IconCheck size={14} stroke={2.6} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

function TaskMenu({ task, actions }: { readonly task: Task; readonly actions: TaskActions }) {
  // A move hands focus to the dial, so the menu must not pull it back to its button.
  const leaving = useRef(false)
  return (
    <Menu.Root>
      <Hint label="More actions">
        <Menu.Trigger
          className={styles.iconButton}
          aria-label={`Actions for ${task.title}`}
          data-nodrag=""
        >
          <IconDots size={19} aria-hidden="true" />
        </Menu.Trigger>
      </Hint>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end">
          <Menu.Popup
            className={`${styles.theme} ${styles.menu}`}
            finalFocus={() => {
              const skip = leaving.current
              leaving.current = false
              return !skip
            }}
          >
            <Menu.Item className={styles.menuItem} onClick={() => actions.startFocus(task.id)}>
              <IconPlayerPlay size={17} aria-hidden="true" />
              Start focus
            </Menu.Item>
            <Menu.Item
              className={styles.menuItem}
              onClick={() => {
                leaving.current = true
                actions.beginMove(task.id)
              }}
            >
              <IconArrowsMove size={17} aria-hidden="true" />
              {task.start === null ? "Place on the dial" : "Move on the dial"}
            </Menu.Item>
            {task.start !== null ? (
              <Menu.Item className={styles.menuItem} onClick={() => actions.unschedule(task.id)}>
                <IconAnchor size={17} aria-hidden="true" />
                Return to the shore
              </Menu.Item>
            ) : null}
            <Menu.Item className={styles.menuItem} onClick={() => actions.edit(task.id)}>
              <IconPencil size={17} aria-hidden="true" />
              Edit task
            </Menu.Item>
            <Menu.Separator className={styles.menuRule} />
            <Menu.Item
              className={`${styles.menuItem} ${styles.menuDanger}`}
              onClick={() => actions.remove(task.id)}
            >
              <IconTrash size={17} aria-hidden="true" />
              Remove task
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

interface AgendaProps {
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly timer: Timer
  readonly now: number | null
  readonly actions: TaskActions
}

/** Today's tasks in time order: the linear way to read the dial. */
export function Agenda({ tasks, selectedId, timer, now, actions }: AgendaProps) {
  return (
    <section className={styles.agenda} aria-labelledby="mp-agenda-title">
      <header className={styles.listHead}>
        <h2 id="mp-agenda-title" className={styles.label}>
          Agenda
        </h2>
        <span className={styles.count}>
          {tasks.length === 0 ? "Empty" : `${tasks.filter((task) => task.done).length} of ${tasks.length} done`}
        </span>
      </header>
      {tasks.length === 0 ? (
        <p className={styles.empty}>
          Nothing is on the dial yet. Drag a pebble from the shore, or press Place on one.
        </p>
      ) : (
        <ol className={styles.agendaList}>
          {tasks.map((task) => {
            const start = task.start ?? 0
            const word = timerWord(task, timer)
            const focused = focusedLabel(task, timer, now)
            return (
              <li
                key={task.id}
                className={styles.agendaItem}
                data-selected={task.id === selectedId ? "" : undefined}
                data-active={word === null ? undefined : ""}
                data-done={task.done ? "" : undefined}
                style={tagStyle(task.tag)}
              >
                <span className={styles.agendaTime}>
                  <span>{formatClock(start)}</span>
                  <span className={styles.agendaEnd}>{formatClock(start + task.durationMin)}</span>
                </span>
                <Pearl task={task} onToggle={actions.toggleDone} />
                <button
                  type="button"
                  className={styles.rowMain}
                  data-row={task.id}
                  aria-current={task.id === selectedId ? "true" : undefined}
                  onClick={() => actions.select(task.id)}
                >
                  <span className={styles.rowTitle}>{task.title}</span>
                  <span className={styles.rowMeta}>
                    <span className={styles.rowTag}>
                      <TagGlyph tag={task.tag} size={14} />
                      {TAG_LABELS[task.tag]}
                    </span>
                    <span>{formatDuration(task.durationMin)}</span>
                    {focused === null ? null : <span>{focused}</span>}
                    {word === null ? null : <span className={styles.rowActive}>{word}</span>}
                  </span>
                </button>
                <TaskMenu task={task} actions={actions} />
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

interface ShoreProps {
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly draggingId: string | null
  /** True while a scheduled task is dragged over the shore, which would return it here. */
  readonly receiving: boolean
  readonly shoreRef: RefObject<HTMLElement | null>
  readonly actions: TaskActions
  readonly onGrab: (id: string, event: ReactPointerEvent<HTMLElement>) => void
}

/** Unscheduled tasks, as pebbles to drag onto the dial. */
export function Shore({ tasks, selectedId, draggingId, receiving, shoreRef, actions, onGrab }: ShoreProps) {
  return (
    <section
      ref={shoreRef}
      className={styles.shore}
      aria-labelledby="mp-shore-title"
      data-receiving={receiving ? "" : undefined}
    >
      <svg className={styles.shoreWave} viewBox="0 0 400 14" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 7Q12.5 0 25 7T50 7T75 7T100 7T125 7T150 7T175 7T200 7T225 7T250 7T275 7T300 7T325 7T350 7T375 7T400 7" />
      </svg>
      <header className={styles.listHead}>
        <h2 id="mp-shore-title" className={styles.label}>
          Shore
        </h2>
        <span className={styles.count}>{tasks.length === 0 ? "Clear" : `${tasks.length} waiting`}</span>
      </header>
      <p className={styles.hint}>
        {receiving
          ? "Release to return the task to the shore."
          : "Drag a pebble onto the dial, or press Place."}
      </p>
      {tasks.length === 0 ? (
        <p className={styles.empty}>The shore is clear. Add a task, or drag one off the dial.</p>
      ) : (
        <ul className={styles.pebbles}>
          {tasks.map((task) => (
            <li
              key={task.id}
              className={styles.pebble}
              data-pebble={task.id}
              data-selected={task.id === selectedId ? "" : undefined}
              data-dragging={task.id === draggingId ? "" : undefined}
              data-done={task.done ? "" : undefined}
              style={tagStyle(task.tag)}
              onPointerDown={(event) => {
                const target = event.target as Element
                if (target.closest("[data-nodrag]") !== null) return
                // Touch scrolls the list unless the press starts on the grip.
                if (event.pointerType === "touch" && target.closest("[data-grip]") === null) return
                onGrab(task.id, event)
              }}
            >
              <span className={styles.grip} data-grip="" aria-hidden="true">
                <IconGripVertical size={18} />
              </span>
              <Pearl task={task} onToggle={actions.toggleDone} />
              <button
                type="button"
                className={styles.rowMain}
                data-row={task.id}
                aria-current={task.id === selectedId ? "true" : undefined}
                onClick={() => actions.select(task.id)}
              >
                <span className={styles.rowTitle}>{task.title}</span>
                <span className={styles.rowMeta}>
                  <span className={styles.rowTag}>
                    <TagGlyph tag={task.tag} size={14} />
                    {TAG_LABELS[task.tag]}
                  </span>
                  <span>{formatDuration(task.durationMin)}</span>
                </span>
              </button>
              <Hint label="Place on the dial">
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Place on the dial: ${task.title}`}
                  data-nodrag=""
                  onClick={() => actions.beginMove(task.id)}
                >
                  <IconTargetArrow size={19} aria-hidden="true" />
                </button>
              </Hint>
              <TaskMenu task={task} actions={actions} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
