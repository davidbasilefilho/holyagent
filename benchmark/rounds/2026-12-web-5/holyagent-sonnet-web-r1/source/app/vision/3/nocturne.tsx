"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconList,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useRef, useState } from "react"

import { FastClock } from "../../tide/fast-clock"
import {
  categoryName,
  clockText,
  dayTotals,
  isScheduled,
  lengthText,
  remainingSeconds,
  scheduledTasks,
  spanText,
  type Task,
  timerText,
  waitingTasks,
} from "../../tide/model"
import { Notices } from "../../tide/notices"
import { Placement } from "../../tide/placement"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { useTaskDrag } from "../../tide/use-task-drag"
import { useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/use-today"
import { CategoryIcon } from "./category-icon"
import { Clock } from "./clock"
import { angleOf, MARGIN, minutesAt, SIZE, wrap } from "./geometry"
import { WeekRings } from "./week-rings"

import styles from "./nocturne.module.css"

/** Where on the preview the pointer holds a task: the middle of its badge. */
const hold = () => ({ x: 22, y: 22 })

/** Vision 3: the day as a clock face seen at night. */
export const Nocturne = ({ builtOn }: { readonly builtOn: string }) => {
  const tide = useTide("strict")
  const { today, lastWeek, lastWeekSpan } = useToday(builtOn)
  const [view, setView] = useState<"day" | "week">("day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const face = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const { selected, placing, placingTask, timed } = tide

  // The ring turns so the selected task, or the slot it is being moved to, comes to the top.
  const top =
    placing !== null && placingTask !== undefined
      ? placing.start + placingTask.minutes / 2
      : selected !== undefined && isScheduled(selected)
        ? selected.start + selected.minutes / 2
        : null
  const turn = top === null ? 0 : -angleOf(top)

  const { drag, previewRef, begin } = useTaskDrag({
    tide,
    hold,
    settle: { duration: 600, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
    locate: ({ x, y, task }) => {
      const ring = face.current?.getBoundingClientRect()
      if (ring) {
        const dx = x - (ring.left + ring.width / 2)
        const dy = y - (ring.top + ring.height / 2)
        const distance = (Math.hypot(dx, dy) / ring.width) * (SIZE - 2 * MARGIN)
        if (distance > 170 && distance < 345) {
          const angle = wrap((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
          return minutesAt(Math.max(-170, Math.min(170, angle))) - task.minutes / 2
        }
      }
      const bank = list.current?.getBoundingClientRect()
      const over = bank && x > bank.left && x < bank.right && y > bank.top && y < bank.bottom
      return over ? "waiting" : null
    },
  })

  const scheduled = scheduledTasks(tide.tasks)
  const waiting = waitingTasks(tide.tasks)
  const totals = dayTotals(tide.tasks)
  const pick = (task: Task) => tide.select(tide.selectedId === task.id ? null : task.id)

  return (
    <div
      className={`${styles.theme} ${styles.page}`}
      style={{ "--tick": tide.fast ? "250ms" : "1s" } as CSSProperties}
    >
      <header className={styles.header}>
        <h1 className={styles.date}>
          {today.weekday}{" "}
          <span>
            {today.day} {today.month}
          </span>
        </h1>
        <p className={styles.totals}>
          {view === "week" && timed !== undefined ? (
            <>
              <strong>{timerText(remainingSeconds(timed))}</strong> left of {timed.title}
            </>
          ) : (
            <>
              <strong>{lengthText(Math.floor(totals.focused))}</strong> focused of{" "}
              {lengthText(totals.planned)}, {totals.done} of {totals.count} done
            </>
          )}
        </p>
        <div className={styles.controls}>
          <ToggleGroup
            className={styles.views}
            aria-label="View"
            value={[view]}
            onValueChange={([next]) => {
              if (next === "day" || next === "week") setView(next)
            }}
          >
            <Toggle value="day" className={styles.view}>
              Day
            </Toggle>
            <Toggle value="week" className={styles.view}>
              Week
            </Toggle>
          </ToggleGroup>
          <FastClock tide={tide} styles={styles} />
          <Link href="/" prefetch={false} className={styles.home}>
            Tide
          </Link>
        </div>
      </header>

      {view === "week" ? (
        <main className={styles.weekMain} key="week">
          <WeekRings dates={lastWeek} span={lastWeekSpan} />
        </main>
      ) : (
        <main className={styles.main} key="day">
          <section className={styles.ring} aria-label="The day as a ring">
            <Clock tide={tide} drag={drag} begin={begin} face={face} turn={turn} />
          </section>

          <section
            className={styles.detail}
            aria-labelledby="night-detail"
            data-empty={(selected === undefined && placing === null) || undefined}
          >
            {placing !== null && placingTask !== undefined ? (
              <>
                <h2 id="night-detail" className={styles.detailTitle}>
                  Turn the ring to a free hour
                </h2>
                <p className={styles.soft}>
                  {placingTask.title}, {lengthText(placingTask.minutes)}
                </p>
                <Placement tide={tide} styles={styles} />
              </>
            ) : selected === undefined ? (
              <>
                <h2 id="night-detail" className={styles.detailTitle}>
                  No task selected
                </h2>
                <p className={styles.soft}>
                  Select one and the ring turns to it. Drag one onto the ring to give it an hour.
                </p>
              </>
            ) : (
              <div
                key={selected.id}
                className={styles.detailBody}
                data-category={selected.category}
              >
                <h2 id="night-detail" className={styles.detailTitle}>
                  {selected.title}
                </h2>
                <p className={styles.detailMeta}>
                  <span className={styles.badge}>
                    <CategoryIcon category={selected.category} />
                  </span>
                  <span>
                    {selected.start === null
                      ? `${lengthText(selected.minutes)}, no hour yet`
                      : spanText(selected.start, selected.minutes)}
                    <br />
                    {categoryName(selected.category)}
                    {selected.focused > 0
                      ? `, ${Math.floor(selected.focused / 60)} of ${selected.minutes} min focused`
                      : ""}
                  </span>
                </p>
                <div className={styles.actions}>
                  <Button className={styles.action} onClick={() => tide.toggleDone(selected.id)}>
                    <IconCheck size={18} aria-hidden="true" />
                    {selected.done ? "Reopen" : "Done"}
                  </Button>
                  <Button className={styles.action} onClick={() => tide.placeBegin(selected.id)}>
                    <IconRotateClockwise size={18} aria-hidden="true" />
                    {isScheduled(selected) ? "Move" : "Place"}
                  </Button>
                  <Button
                    className={styles.action}
                    onClick={() => setEditing({ mode: "edit", id: selected.id })}
                  >
                    <IconPencil size={18} aria-hidden="true" />
                    Edit
                  </Button>
                  {isScheduled(selected) ? (
                    <Button className={styles.action} onClick={() => tide.unschedule(selected.id)}>
                      <IconList size={18} aria-hidden="true" />
                      Unschedule
                    </Button>
                  ) : null}
                  <Button className={styles.action} onClick={() => tide.remove(selected.id)}>
                    <IconTrash size={18} aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              </div>
            )}
          </section>

          <section
            ref={list}
            className={styles.waiting}
            aria-labelledby="night-waiting"
            data-target={drag?.target?.kind === "waiting" || undefined}
          >
            <div className={styles.listHead}>
              <h2 className={styles.listTitle} id="night-waiting">
                Unscheduled
              </h2>
              <Button className={styles.add} onClick={() => setEditing({ mode: "add" })}>
                <IconPlus size={18} aria-hidden="true" />
                Add task
              </Button>
            </div>
            {waiting.length === 0 ? (
              <p className={styles.soft}>Every task has its hour.</p>
            ) : (
              <ul className={styles.rows}>
                {waiting.map((task) => (
                  <li key={task.id} data-lifted={drag?.task.id === task.id || undefined}>
                    <button
                      type="button"
                      className={`${styles.row} ${styles.rowDrag}`}
                      data-task-block={task.id}
                      data-category={task.category}
                      data-done={task.done || undefined}
                      aria-pressed={tide.selectedId === task.id}
                      onPointerDown={(event) => begin(event, task)}
                      onClick={() => pick(task)}
                    >
                      <span className={styles.badge}>
                        <CategoryIcon category={task.category} />
                      </span>
                      <span className={styles.rowTitle}>{task.title}</span>
                      <span className={styles.rowTime}>{task.minutes} min</span>
                      <span className="visually-hidden">
                        {categoryName(task.category)}
                        {task.done ? ", done" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.agenda} aria-labelledby="night-agenda">
            <div className={styles.listHead}>
              <h2 className={styles.listTitle} id="night-agenda">
                Agenda
              </h2>
            </div>
            <ol className={styles.rows}>
              {scheduled.map((task, index) => (
                <li key={task.id}>
                  <button
                    type="button"
                    className={styles.row}
                    data-category={task.category}
                    data-done={task.done || undefined}
                    aria-pressed={tide.selectedId === task.id}
                    onClick={() => pick(task)}
                  >
                    <span className={styles.badge}>
                      {task.done ? (
                        <IconCheck size={16} stroke={2.5} aria-label="Done" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className={styles.rowTitle}>{task.title}</span>
                    <span className={styles.rowTime}>
                      {clockText(task.start)}
                      <span className="visually-hidden">
                        {" "}
                        to {clockText(task.start + task.minutes)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </main>
      )}

      {drag === null ? null : (
        <div
          ref={previewRef}
          className={styles.preview}
          data-category={drag.task.category}
          aria-hidden="true"
        >
          <span className={styles.badge}>
            <CategoryIcon category={drag.task.category} />
          </span>
          {drag.task.title}
        </div>
      )}

      {timed === undefined ? null : (
        <section className={styles.live} aria-label="Focus in progress">
          <span className={styles.liveTime}>{timerText(remainingSeconds(timed))}</span>
          <span className={styles.liveTitle}>{timed.title}</span>
          <Button
            className={styles.round}
            aria-label={tide.running ? "Pause focus" : "Resume focus"}
            onClick={() => (tide.running ? tide.pause() : tide.start(timed.id))}
          >
            {tide.running ? (
              <IconPlayerPauseFilled size={18} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={18} aria-hidden="true" />
            )}
          </Button>
        </section>
      )}

      <Notices tide={tide} styles={styles} />
      <TaskDialog
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        theme={styles["theme"] ?? ""}
        waitingLabel="Unscheduled"
        marker={(category) => (
          <span className={styles.badge} data-category={category}>
            <CategoryIcon category={category} />
          </span>
        )}
      />
    </div>
  )
}
