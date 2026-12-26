"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowBackUp,
  IconCheck,
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconTrash,
  IconWand,
} from "@tabler/icons-react"

import { useNow } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { type Focus, spentMs } from "../../tide/store"
import { formatDuration, numberWords } from "../../tide/time"
import { KIND_ICON, TaskTiles, vars } from "./Block"
import {
  KIND_LABEL,
  capitalize,
  filledTiles,
  rangeText,
  segments,
  tileCount,
  tilesText,
} from "./tiles"

import styles from "./mosaic.module.css"

export interface InspectorActions {
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onToggleDone: (task: Task) => void
  readonly onEdit: (task: Task) => void
  readonly onRemove: (task: Task) => void
  readonly onPlace: (task: Task) => void
  readonly onUnschedule: (task: Task) => void
}

/** "Two of six tiles focused", following the clock while this task's session runs. */
function FocusedLine({ task, focus }: { readonly task: Task; readonly focus: Focus | null }) {
  const now = useNow(focus?.taskId === task.id ? 1000 : 60_000)
  const spent = spentMs(task, focus, now ?? 0) / 60_000
  const count = tileCount(task.minutes)
  const filled = filledTiles(task.minutes, spent)
  return (
    <>
      {capitalize(numberWords(filled))} of {numberWords(count)} tiles
      {spent > 0 ? `, ${formatDuration(spent)}` : ""}
    </>
  )
}

interface InspectorProps extends InspectorActions {
  readonly task: Task | null
  readonly focus: Focus | null
}

/** The selected block close up, with everything you can do to it. */
export function Inspector({ task, focus, ...actions }: InspectorProps) {
  if (task === null) {
    return (
      <section className={styles.inspector} aria-labelledby="mosaic-inspector-heading">
        <h2 id="mosaic-inspector-heading" className={styles.inspectorTitle}>
          Nothing selected
        </h2>
        <p className={styles.inspectorHint}>
          Pick a block on the grid or in the tray to see it here. Drag a block to move it, or focus
          it and press Enter, then use the arrow keys.
        </p>
      </section>
    )
  }
  const KindIcon = KIND_ICON[task.kind]
  const count = tileCount(task.minutes)
  const runs = segments(0, count, Number.POSITIVE_INFINITY)
  const rows = Math.ceil(count / 4)
  const mine = focus?.taskId === task.id ? focus : null
  return (
    <section
      className={`${styles.inspector} ${styles[task.kind]}`}
      aria-labelledby="mosaic-inspector-heading"
    >
      <div className={styles.inspectorTop}>
        <div
          className={styles.closeUp}
          aria-hidden="true"
          style={vars({ "--rows": rows, "--wide": Math.min(count, 4) })}
        >
          <TaskTiles task={task} segs={runs} focus={focus} />
        </div>
        <div className={styles.inspectorHead}>
          <p className={styles.kindTag}>
            <KindIcon aria-hidden="true" size={16} stroke={2.25} />
            {KIND_LABEL[task.kind]}
            {task.done ? (
              <span className={styles.doneTag}>
                <IconCheck aria-hidden="true" size={14} stroke={3} />
                Done
              </span>
            ) : null}
          </p>
          <h2 id="mosaic-inspector-heading" className={styles.inspectorTitle}>
            {task.title}
          </h2>
        </div>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>When</dt>
          <dd>{task.start === null ? "In the tray" : rangeText(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>
            {formatDuration(task.minutes)}, {tilesText(count)}
          </dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            <FocusedLine task={task} focus={focus} />
          </dd>
        </div>
        {task.note === "" ? null : (
          <div>
            <dt>Note</dt>
            <dd>{task.note}</dd>
          </div>
        )}
      </dl>
      <div className={styles.inspectorActions}>
        {mine === null ? (
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            onClick={() => actions.onStart(task)}
          >
            <IconPlayerPlay aria-hidden="true" size={18} stroke={2.5} />
            Start focus
          </button>
        ) : mine.status === "running" ? (
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            onClick={actions.onPause}
          >
            <IconPlayerPause aria-hidden="true" size={18} stroke={2.5} />
            Pause focus
          </button>
        ) : (
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            onClick={actions.onResume}
          >
            <IconPlayerPlay aria-hidden="true" size={18} stroke={2.5} />
            Resume focus
          </button>
        )}
        <button
          type="button"
          className={styles.button}
          aria-pressed={task.done}
          onClick={() => actions.onToggleDone(task)}
        >
          <IconCheck aria-hidden="true" size={18} stroke={3} />
          Done
        </button>
        <button type="button" className={styles.button} onClick={() => actions.onEdit(task)}>
          <IconPencil aria-hidden="true" size={18} stroke={2.25} />
          Edit
        </button>
        <Menu.Root>
          <Menu.Trigger className={styles.button}>
            <IconDots aria-hidden="true" size={18} stroke={2.5} />
            More
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner className={styles.menuPositioner} sideOffset={8} align="end">
              <Menu.Popup className={styles.menu}>
                {task.start === null ? (
                  <Menu.Item className={styles.menuItem} onClick={() => actions.onPlace(task)}>
                    <IconWand aria-hidden="true" size={18} stroke={2.25} />
                    Lay in the next free slot
                  </Menu.Item>
                ) : (
                  <Menu.Item className={styles.menuItem} onClick={() => actions.onUnschedule(task)}>
                    <IconArrowBackUp aria-hidden="true" size={18} stroke={2.25} />
                    Back to the tray
                  </Menu.Item>
                )}
                {mine === null ? null : (
                  <Menu.Item className={styles.menuItem} onClick={actions.onStop}>
                    <IconPlayerStop aria-hidden="true" size={18} stroke={2.25} />
                    Stop focus
                  </Menu.Item>
                )}
                <Menu.Separator className={styles.menuSeparator} />
                <Menu.Item className={styles.menuItem} onClick={() => actions.onRemove(task)}>
                  <IconTrash aria-hidden="true" size={18} stroke={2.25} />
                  Remove…
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
    </section>
  )
}
