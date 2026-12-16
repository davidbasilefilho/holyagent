"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck, IconGripVertical, IconPlus } from "@tabler/icons-react"
import type { KeyboardEvent, MouseEvent, PointerEvent, RefObject } from "react"

import { categoryLabel, formatClock, formatDuration, type Task } from "../../tide/data"
import { useNowMinutes } from "../../tide/use-tide"
import { describeSlot } from "./geometry"

import styles from "./lists.module.css"
import theme from "./theme.module.css"

interface RowHandlers {
  readonly describedBy: string
  readonly onSelect: (id: string) => void
  readonly onToggle: (id: string) => void
  readonly onPointerDown: (event: PointerEvent, id: string) => void
  readonly onKeyDown: (event: KeyboardEvent, task: Task) => void
  readonly onKeyUp: (event: KeyboardEvent) => void
  readonly onBlur: (task: Task) => void
}

function DoneBox({
  task,
  onToggle,
}: {
  readonly task: Task
  readonly onToggle: (id: string) => void
}) {
  return (
    <Checkbox.Root
      className={styles.check}
      checked={task.done}
      onCheckedChange={() => onToggle(task.id)}
      aria-label={`Done: ${task.title}`}
      data-nodrag=""
    >
      <Checkbox.Indicator className={styles.checkMark}>
        <IconCheck size={16} stroke={3} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

interface UnscheduledProps extends RowHandlers {
  readonly listRef: RefObject<HTMLElement | null>
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly movingId: string | null
  readonly dropTarget: boolean
  readonly onAdd: (event: MouseEvent<HTMLElement>) => void
}

/** Tasks waiting for a place on the dial; also where a dragged arc is dropped to unschedule it. */
export function UnscheduledList({
  listRef,
  tasks,
  selectedId,
  movingId,
  dropTarget,
  onAdd,
  ...handlers
}: UnscheduledProps) {
  return (
    <section
      ref={listRef}
      className={styles.section}
      data-drop-target={dropTarget || undefined}
      aria-labelledby="nocturne-unscheduled"
    >
      <header className={styles.head}>
        <h2 id="nocturne-unscheduled" className={styles.heading}>
          Unscheduled <span className={styles.count}>{tasks.length}</span>
        </h2>
        <button type="button" className={`${theme.button} ${styles.add}`} onClick={onAdd}>
          <IconPlus size={18} aria-hidden="true" />
          New task
        </button>
      </header>
      {tasks.length === 0 ? (
        <p className={styles.empty}>
          Every task has a place on the dial. Add a task to plan more of the night.
        </p>
      ) : (
        <>
          <p className={styles.hint}>Drag a task onto the ring, or focus it and press Space.</p>
          {/* The explicit role keeps list semantics in Safari, which drops them for `list-style: none`. */}
          {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles */}
          <ul className={styles.list} role="list">
            {tasks.map((task) => (
              <li
                key={task.id}
                className={`${styles.row} ${theme.cat}`}
                data-category={task.category}
                data-selected={selectedId === task.id || undefined}
                data-moving={movingId === task.id || undefined}
                onPointerDown={(event) => handlers.onPointerDown(event, task.id)}
              >
                <span className={styles.grip} data-grip="" aria-hidden="true">
                  <IconGripVertical size={20} />
                </span>
                <button
                  type="button"
                  className={styles.main}
                  aria-pressed={selectedId === task.id}
                  aria-describedby={handlers.describedBy}
                  onClick={() => handlers.onSelect(task.id)}
                  onKeyDown={(event) => handlers.onKeyDown(event, task)}
                  onKeyUp={handlers.onKeyUp}
                  onBlur={() => handlers.onBlur(task)}
                >
                  <span className={styles.title} data-done={task.done || undefined}>
                    {task.title}
                  </span>
                  <span className={styles.meta}>
                    <span className={styles.kind}>
                      <span className={theme.swatch} aria-hidden="true" />
                      {categoryLabel(task.category)}
                    </span>
                    <span>{formatDuration(task.minutes)}</span>
                  </span>
                </button>
                <DoneBox task={task} onToggle={handlers.onToggle} />
              </li>
            ))}
          </ul>
        </>
      )}
      <p className={styles.dropNote} aria-hidden="true">
        Drop here to take it off the dial
      </p>
    </section>
  )
}

interface AgendaProps extends RowHandlers {
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly movingId: string | null
}

/** The schedule as a list, in the same order and numbering as the arcs on the dial. */
export function Agenda({ tasks, selectedId, movingId, ...handlers }: AgendaProps) {
  const now = useNowMinutes()
  const nextIndex = now === null ? -1 : tasks.findIndex((task) => (task.start ?? 0) > now)
  const nowAt = now === null ? -1 : nextIndex === -1 ? tasks.length : nextIndex
  const nowText = now === null ? null : formatClock(now)

  return (
    <section className={styles.section} aria-labelledby="nocturne-agenda">
      <header className={styles.head}>
        <h2 id="nocturne-agenda" className={styles.heading}>
          Agenda <span className={styles.count}>{tasks.length}</span>
        </h2>
      </header>
      {tasks.length === 0 ? (
        <p className={styles.empty}>
          Nothing is scheduled. Drag a task from the list onto the ring.
        </p>
      ) : (
        // oxlint-disable-next-line jsx-a11y/no-redundant-roles
        <ol className={styles.list} role="list">
          {tasks.map((task, index) => (
            <AgendaItem
              key={task.id}
              task={task}
              index={index}
              selected={selectedId === task.id}
              moving={movingId === task.id}
              nowLabel={nowAt === index ? nowText : null}
              {...handlers}
            />
          ))}
          {nowText !== null && nowAt === tasks.length && (
            <li className={styles.now}>
              <span className={styles.nowRule} aria-hidden="true" />
              Now, {nowText}
            </li>
          )}
        </ol>
      )}
    </section>
  )
}

interface AgendaItemProps extends RowHandlers {
  readonly task: Task
  readonly index: number
  readonly selected: boolean
  readonly moving: boolean
  readonly nowLabel: string | null
}

function AgendaItem({ task, index, selected, moving, nowLabel, ...handlers }: AgendaItemProps) {
  if (task.start === null) return null
  return (
    <>
      {nowLabel !== null && (
        <li className={styles.now}>
          <span className={styles.nowRule} aria-hidden="true" />
          Now, {nowLabel}
        </li>
      )}
      <li
        className={`${styles.row} ${theme.cat}`}
        data-category={task.category}
        data-selected={selected || undefined}
        data-moving={moving || undefined}
        onPointerDown={(event) => handlers.onPointerDown(event, task.id)}
      >
        <span className={styles.number} aria-hidden="true">
          {index + 1}
        </span>
        <button
          type="button"
          className={styles.main}
          aria-pressed={selected}
          aria-describedby={handlers.describedBy}
          onClick={() => handlers.onSelect(task.id)}
          onKeyDown={(event) => handlers.onKeyDown(event, task)}
          onKeyUp={handlers.onKeyUp}
          onBlur={() => handlers.onBlur(task)}
        >
          <span className={styles.title} data-done={task.done || undefined}>
            {task.title}
          </span>
          <span className={styles.meta}>
            <span>{describeSlot(task.start, task.minutes)}</span>
            <span className={styles.kind}>
              <span className={theme.swatch} aria-hidden="true" />
              {categoryLabel(task.category)}
            </span>
          </span>
        </button>
        <DoneBox task={task} onToggle={handlers.onToggle} />
      </li>
    </>
  )
}
