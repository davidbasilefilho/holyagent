"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Meter } from "@base-ui/react/meter"
import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import {
  IconArrowBackUp,
  IconArrowLeft,
  IconArrowsMove,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, type FormEvent, type RefObject, useRef, useState } from "react"

import {
  REVIEW_WEEK,
  TAG_LABEL,
  TideProvider,
  formatClock,
  formatDelta,
  formatDuration,
  formatDurationShort,
  formatSpan,
  formatTimer,
  minuteOfDay,
  speakTimer,
  summarizeWeek,
  taskFocusedMs,
  taskRemainingMs,
  useNow,
  useScheduleDrag,
  useTide,
  type DropTarget,
  type FocusState,
  type ScheduleDrag,
  type Task,
  type TaskInput,
} from "../../../lib/tide"
import { DayDial, WeekDial } from "./dial"
import { TAG_COLOR, offsetToMinute } from "./geometry"
import styles from "./orbit.module.css"
import { TaskDialog } from "./task-dialog"

/** Vision 3 of Tide: the day as one revolution of a 24-hour dial. */
export function Orbit() {
  return (
    <TideProvider>
      <Toast.Provider timeout={6000}>
        <OrbitApp />
        <Toasts />
      </Toast.Provider>
    </TideProvider>
  )
}

type Mode = "day" | "week"

function OrbitApp() {
  const tide = useTide()
  const now = useNow(1000)
  const toast = Toast.useToastManager()
  const [mode, setMode] = useState<Mode>("day")
  const [selectedId, setSelectedId] = useState<string | null>("t-plan")
  const [dialog, setDialog] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  })
  const svgRef = useRef<SVGSVGElement>(null)
  const trayRef = useRef<HTMLElement>(null)

  const drag = useScheduleDrag({
    resolveTarget(x, y): DropTarget {
      const tray = trayRef.current?.getBoundingClientRect()
      if (tray && x >= tray.left && x <= tray.right && y >= tray.top && y <= tray.bottom) {
        return { kind: "tray" }
      }
      const svg = svgRef.current?.getBoundingClientRect()
      if (!svg) return null
      const radius = svg.width / 2
      const dx = x - (svg.left + radius)
      const dy = y - (svg.top + svg.height / 2)
      const distance = Math.hypot(dx, dy)
      if (distance > radius * 1.04 || distance < radius * 0.22) return null
      return { kind: "timeline", minute: offsetToMinute(dx, dy) }
    },
  })

  const selected = selectedId ? tide.getTask(selectedId) : undefined
  const focusTask = tide.focus ? tide.getTask(tide.focus.taskId) : undefined
  const editing = dialog.id ? tide.getTask(dialog.id) : undefined

  function openAdd() {
    setDialog((d) => ({ open: true, id: null, key: d.key + 1 }))
  }
  function openEdit(id: string) {
    setDialog((d) => ({ open: true, id, key: d.key + 1 }))
  }

  function save(input: Required<TaskInput>) {
    if (dialog.id && editing) {
      tide.updateTask(editing.id, {
        title: input.title,
        notes: input.notes,
        tag: input.tag,
        durationMin: input.durationMin,
      })
      if (input.startMin === null) tide.unscheduleTask(editing.id)
      else tide.scheduleTask(editing.id, input.startMin)
      tide.announce(`Saved ${input.title}.`)
    } else {
      const id = tide.addTask(input)
      setSelectedId(id)
      tide.announce(
        input.startMin === null
          ? `Added ${input.title} to unscheduled.`
          : `Added ${input.title} at ${formatClock(input.startMin)}.`,
      )
    }
    setDialog((d) => ({ ...d, open: false }))
  }

  function remove(task: Task) {
    tide.removeTask(task.id)
    if (selectedId === task.id) setSelectedId(null)
    setDialog((d) => ({ ...d, open: false }))
    const toastId = toast.add({
      title: "Task removed",
      description: task.title,
      actionProps: {
        children: (
          <>
            <IconArrowBackUp size={16} aria-hidden="true" /> Undo
          </>
        ),
        onClick: () => {
          const id = tide.addTask({
            title: task.title,
            notes: task.notes,
            tag: task.tag,
            durationMin: task.durationMin,
            startMin: task.startMin,
          })
          tide.updateTask(id, { done: task.done, focusedMs: task.focusedMs })
          setSelectedId(id)
          toast.close(toastId)
          tide.announce(`Restored ${task.title}.`)
        },
      },
    })
  }

  function toggleDone(task: Task) {
    tide.toggleDone(task.id)
    tide.announce(task.done ? `${task.title} marked not done.` : `${task.title} done.`)
  }

  function startFocus(task: Task) {
    tide.startFocus(task.id)
    setSelectedId(task.id)
    tide.announce(
      `Focus started on ${task.title}. ${speakTimer(Math.max(0, taskRemainingMs(task, null, null)))} planned time left.`,
    )
  }
  function pause() {
    tide.pauseFocus()
    tide.announce("Focus paused.")
  }
  function resume() {
    tide.resumeFocus()
    tide.announce("Focus resumed.")
  }
  function stop() {
    if (focusTask) {
      tide.announce(`Focus stopped. ${speakTimer(taskFocusedMs(focusTask, tide.focus, Date.now()))} focused on ${focusTask.title}.`)
    }
    tide.stopFocus()
  }

  function moveWithKeyboard(task: Task) {
    const handle = document.querySelector<HTMLElement | SVGElement>(`[data-drag-handle="${CSS.escape(task.id)}"]`)
    handle?.focus()
    drag.pickUp(task)
  }

  const actions: TaskActions = {
    select: setSelectedId,
    edit: openEdit,
    remove,
    toggleDone,
    startFocus,
    pause,
    resume,
    stop,
    move: moveWithKeyboard,
    unschedule: (task) => {
      tide.unscheduleTask(task.id)
      tide.announce(`${task.title} moved back to unscheduled.`)
    },
  }

  const dragged = drag.drag ? tide.getTask(drag.drag.taskId) : undefined

  return (
    <div className={styles.root} data-dragging={drag.drag ? drag.drag.mode : undefined}>
      <Tabs.Root value={mode} onValueChange={(value) => setMode(value as Mode)} className={styles.tabsRoot}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <Link href="/" prefetch={false} className={styles.homeLink} aria-label="All visions">
              <IconArrowLeft size={18} aria-hidden="true" />
            </Link>
            <div>
              <p className={styles.wordmark}>
                Tide <span className={styles.wordmarkSub}>Orbit</span>
              </p>
              <p className={styles.dateLine}>
                {now === null
                  ? "Today"
                  : new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
              </p>
            </div>
          </div>
          <Tabs.List className={styles.tabList} aria-label="View">
            <Tabs.Tab value="day" className={styles.tab}>
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              Last week
            </Tabs.Tab>
            <Tabs.Indicator className={styles.tabIndicator} />
          </Tabs.List>
        </header>

        <Tabs.Panel value="day" className={styles.panel}>
          <h1 className={styles.srOnly}>Tide Orbit: today</h1>
          <div className={styles.day}>
            <Tray
              trayRef={trayRef}
              tasks={tide.unscheduled}
              selectedId={selectedId}
              drag={drag}
              focus={tide.focus}
              actions={actions}
              onAdd={(input) => {
                const id = tide.addTask(input)
                setSelectedId(id)
                tide.announce(`Added ${input.title} to unscheduled.`)
              }}
              onOpenAdd={openAdd}
              dropActive={drag.drag?.target?.kind === "tray" && dragged?.startMin !== null}
            />
            <div className={styles.dialColumn}>
              <DayDial
                scheduled={tide.scheduled}
                selectedId={selectedId}
                onSelect={setSelectedId}
                drag={drag}
                now={now}
                focus={tide.focus}
                segments={tide.segments}
                getTask={(id) => tide.getTask(id)}
                svgRef={svgRef}
                center={
                  <CenterReadout
                    now={now}
                    focus={tide.focus}
                    focusTask={focusTask}
                    featured={selected ?? nextTask(tide.scheduled, now)}
                    drag={drag}
                    dragged={dragged}
                    actions={actions}
                  />
                }
              />
              <Legend />
            </div>
            <aside className={styles.side} aria-label="Selected task and today's agenda">
              <Details task={selected} now={now} focus={tide.focus} actions={actions} />
              <Agenda tasks={tide.scheduled} selectedId={selectedId} now={now} focus={tide.focus} onSelect={setSelectedId} />
            </aside>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="week" className={styles.panel}>
          <h1 className={styles.srOnly}>Tide Orbit: last week in review</h1>
          <WeekReview />
        </Tabs.Panel>
      </Tabs.Root>

      {drag.drag?.mode === "pointer" && dragged && (
        <div ref={drag.ghostRef} className={styles.ghost} aria-hidden="true">
          <div className={styles.ghostInner}>
            <span className={styles.dot} style={{ background: TAG_COLOR[dragged.tag] }} />
            <span className={styles.ghostTitle}>{dragged.title}</span>
            <span className={styles.ghostTime}>
              {drag.drag.target?.kind === "timeline"
                ? formatClock(drag.drag.target.minute)
                : drag.drag.target?.kind === "tray"
                  ? "Unschedule"
                  : formatDurationShort(dragged.durationMin)}
            </span>
          </div>
        </div>
      )}

      <TaskDialog
        open={dialog.open}
        formKey={dialog.key}
        task={editing}
        allTasks={tide.tasks}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSave={save}
        onRemove={editing ? () => remove(editing) : undefined}
      />
    </div>
  )
}

interface TaskActions {
  readonly select: (id: string) => void
  readonly edit: (id: string) => void
  readonly remove: (task: Task) => void
  readonly toggleDone: (task: Task) => void
  readonly startFocus: (task: Task) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly move: (task: Task) => void
  readonly unschedule: (task: Task) => void
}

function nextTask(scheduled: readonly Task[], now: number | null): Task | undefined {
  const nowMin = now === null ? 0 : minuteOfDay(now)
  return (
    scheduled.find((t) => !t.done && (t.startMin ?? 0) + t.durationMin > nowMin) ?? scheduled.find((t) => !t.done)
  )
}

function whenLabel(task: Task, now: number | null): string {
  if (task.startMin === null) return "Unscheduled"
  if (task.done) return "Done"
  if (now === null) return "Today"
  const nowMin = minuteOfDay(now)
  if (nowMin < task.startMin) return "Up next"
  if (nowMin < task.startMin + task.durationMin) return "Now"
  return "Earlier"
}

/* ------------------------------------------------------------------ */

function CenterReadout({
  now,
  focus,
  focusTask,
  featured,
  drag,
  dragged,
  actions,
}: {
  readonly now: number | null
  readonly focus: FocusState | null
  readonly focusTask: Task | undefined
  readonly featured: Task | undefined
  readonly drag: ScheduleDrag
  readonly dragged: Task | undefined
  readonly actions: TaskActions
}) {
  const session = drag.drag
  if (session && dragged) {
    const target = session.target
    return (
      <div className={styles.readout} key="drag">
        <p className={styles.readoutEyebrow}>{session.mode === "keyboard" ? "Moving" : "Placing"}</p>
        <p className={styles.readoutTitle}>{dragged.title}</p>
        <p className={styles.readoutSpan}>
          {target?.kind === "timeline"
            ? formatSpan(target.minute, target.minute + dragged.durationMin)
            : target?.kind === "tray"
              ? "Back to unscheduled"
              : "Outside the dial"}
        </p>
        <p className={styles.readoutHint}>
          {session.mode === "keyboard" ? "Arrows move · Enter drops · Esc cancels" : "Release to drop"}
        </p>
      </div>
    )
  }

  if (focus && focusTask) {
    const remaining = taskRemainingMs(focusTask, focus, now)
    const over = remaining < 0
    return (
      <div className={styles.readout} key="focus" data-state={focus.status}>
        <p className={styles.readoutEyebrow}>
          <span className={styles.pulseDot} aria-hidden="true" />
          {focus.status === "running" ? "Focusing" : "Paused"}
        </p>
        <p className={styles.readoutTitle}>{focusTask.title}</p>
        <p className={styles.readoutTimer} role="timer" aria-label={`${over ? "Over by" : "Remaining"} ${speakTimer(remaining)}`}>
          {now === null ? "--:--" : over ? `+${formatTimer(-remaining)}` : formatTimer(remaining)}
        </p>
        <p className={styles.readoutSub}>{over ? "over plan" : `left of ${formatDurationShort(focusTask.durationMin)}`}</p>
        <div className={styles.readoutControls}>
          {focus.status === "running" ? (
            <button type="button" className={styles.roundButton} onClick={actions.pause} aria-label="Pause focus">
              <IconPlayerPauseFilled size={18} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className={styles.roundButtonGold} onClick={actions.resume} aria-label="Resume focus">
              <IconPlayerPlayFilled size={18} aria-hidden="true" />
            </button>
          )}
          <button type="button" className={styles.roundButton} onClick={actions.stop} aria-label="Stop focus">
            <IconPlayerStopFilled size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    )
  }

  const clock = now === null ? null : formatClock(minuteOfDay(now))
  return (
    <div className={styles.readout} key="idle">
      <p className={styles.readoutClock}>
        {clock ? clock.slice(0, -3) : "--:--"}
        <span className={styles.readoutAmPm}>{clock ? clock.slice(-2) : ""}</span>
      </p>
      {featured ? (
        <>
          <p className={styles.readoutEyebrow}>{whenLabel(featured, now)}</p>
          <p className={styles.readoutTitle}>{featured.title}</p>
          {!featured.done && (
            <button type="button" className={styles.beginButton} onClick={() => actions.startFocus(featured)}>
              <IconPlayerPlayFilled size={14} aria-hidden="true" />
              Focus
              <span className={styles.srOnly}> on {featured.title}</span>
            </button>
          )}
        </>
      ) : (
        <p className={styles.readoutEyebrow}>A clear sky</p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function Tray({
  trayRef,
  tasks,
  selectedId,
  drag,
  focus,
  actions,
  onAdd,
  onOpenAdd,
  dropActive,
}: {
  readonly trayRef: RefObject<HTMLElement | null>
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly drag: ScheduleDrag
  readonly focus: FocusState | null
  readonly actions: TaskActions
  readonly onAdd: (input: TaskInput) => void
  readonly onOpenAdd: () => void
  readonly dropActive: boolean
}) {
  const [draft, setDraft] = useState("")

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    // "Call the bank 15m" or "Write 1h" sets the duration.
    const match = /\s+(\d+)\s*(m|min|h|hr)$/i.exec(text)
    let durationMin = 30
    let title = text
    if (match?.[1] && match[2]) {
      durationMin = Number(match[1]) * (match[2].toLowerCase().startsWith("h") ? 60 : 1)
      title = text.slice(0, match.index)
    }
    onAdd({ title, durationMin })
    setDraft("")
  }

  return (
    <section ref={trayRef} className={styles.tray} data-drop-active={dropActive || undefined} aria-labelledby="orbit-tray-title">
      <div className={styles.sectionHead}>
        <h2 id="orbit-tray-title" className={styles.sectionTitle}>
          Unscheduled <span className={styles.count}>{tasks.length}</span>
        </h2>
        <button type="button" className={styles.iconButton} onClick={onOpenAdd} aria-label="New task with details">
          <IconPlus size={18} aria-hidden="true" />
        </button>
      </div>
      <p className={styles.trayHint}>Drag a body onto the dial, or focus its grip and press Space.</p>
      <form className={styles.quickAdd} onSubmit={submit}>
        <label htmlFor="orbit-quick-add" className={styles.srOnly}>
          Add a task (end with a duration like 45m or 1h)
        </label>
        <input
          id="orbit-quick-add"
          className={styles.quickInput}
          placeholder="Add a task… 45m"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          autoComplete="off"
        />
        <button type="submit" className={styles.quickButton} aria-label="Add task" disabled={!draft.trim()}>
          <IconPlus size={16} aria-hidden="true" />
        </button>
      </form>
      <ul className={styles.trayList}>
        {tasks.map((task) => {
          const lifted = drag.drag?.taskId === task.id
          const focusing = focus?.taskId === task.id
          return (
            <li
              key={task.id}
              className={styles.body}
              data-selected={selectedId === task.id || undefined}
              data-lifted={lifted || undefined}
              data-done={task.done || undefined}
              style={{ "--tag": TAG_COLOR[task.tag] } as CSSProperties}
              {...drag.getCardPointerProps(task)}
            >
              <button
                type="button"
                className={styles.grip}
                aria-label={`Move ${task.title}`}
                {...drag.getHandleProps(task)}
              >
                <IconGripVertical size={16} aria-hidden="true" />
              </button>
              <span className={styles.planet} aria-hidden="true" />
              <button type="button" className={styles.bodyMain} onClick={() => actions.select(task.id)}>
                <span className={styles.bodyTitle}>
                  {task.done && <IconCheck size={14} aria-label="Done" />} {task.title}
                </span>
                <span className={styles.bodyMeta}>
                  {formatDuration(task.durationMin)} · {TAG_LABEL[task.tag]}
                </span>
              </button>
              <button
                type="button"
                className={styles.bodyAction}
                onClick={() => actions.startFocus(task)}
                aria-label={`Focus on ${task.title} now`}
                disabled={focusing}
              >
                <IconPlayerPlayFilled size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.bodyAction}
                onClick={() => actions.edit(task.id)}
                aria-label={`Edit ${task.title}`}
              >
                <IconPencil size={15} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      {tasks.length === 0 && <p className={styles.empty}>Everything is in orbit.</p>}
      <p className={styles.dropNote} aria-hidden="true">
        Release to unschedule
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------ */

function Details({
  task,
  now,
  focus,
  actions,
}: {
  readonly task: Task | undefined
  readonly now: number | null
  readonly focus: FocusState | null
  readonly actions: TaskActions
}) {
  if (!task) {
    return (
      <section className={styles.details} aria-label="Selected task">
        <p className={styles.empty}>Select an arc on the dial, or a body in the list, to see it here.</p>
      </section>
    )
  }
  const focused = taskFocusedMs(task, focus, now)
  const plannedMs = task.durationMin * 60_000
  const active = focus?.taskId === task.id
  return (
    <section className={styles.details} aria-labelledby="orbit-details-title" key={task.id}>
      <p className={styles.detailsEyebrow}>
        <span className={styles.dot} style={{ background: TAG_COLOR[task.tag] }} aria-hidden="true" />
        {TAG_LABEL[task.tag]} · {whenLabel(task, now)}
      </p>
      <h2 id="orbit-details-title" className={styles.detailsTitle} data-done={task.done || undefined}>
        {task.title}
      </h2>
      <p className={styles.detailsSpan}>
        {task.startMin === null
          ? `${formatDuration(task.durationMin)}, not on the dial yet`
          : `${formatSpan(task.startMin, task.startMin + task.durationMin)} · ${formatDuration(task.durationMin)}`}
      </p>
      {task.notes && <p className={styles.detailsNotes}>{task.notes}</p>}

      <Meter.Root value={Math.min(focused, plannedMs)} max={plannedMs} className={styles.meter}>
        <div className={styles.meterHead}>
          <Meter.Label className={styles.meterLabel}>Focused</Meter.Label>
          <span className={styles.meterValue}>
            {now === null && active ? "…" : `${formatDurationShort(focused / 60_000)} of ${formatDurationShort(task.durationMin)}`}
          </span>
        </div>
        <Meter.Track className={styles.meterTrack}>
          <Meter.Indicator className={styles.meterIndicator} />
        </Meter.Track>
      </Meter.Root>

      <div className={styles.detailsActions}>
        {!active ? (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => actions.startFocus(task)}
            disabled={task.done}
          >
            <IconPlayerPlayFilled size={14} aria-hidden="true" /> Start focus
          </button>
        ) : focus.status === "running" ? (
          <button type="button" className={styles.primaryButton} onClick={actions.pause}>
            <IconPlayerPauseFilled size={14} aria-hidden="true" /> Pause
          </button>
        ) : (
          <button type="button" className={styles.primaryButton} onClick={actions.resume}>
            <IconPlayerPlayFilled size={14} aria-hidden="true" /> Resume
          </button>
        )}
        {active && (
          <button type="button" className={styles.ghostButton} onClick={actions.stop}>
            <IconPlayerStopFilled size={14} aria-hidden="true" /> Stop
          </button>
        )}
        <span className={styles.checkLabel}>
          <Checkbox.Root
            id="orbit-done"
            checked={task.done}
            onCheckedChange={() => actions.toggleDone(task)}
            className={styles.checkbox}
            aria-labelledby="orbit-done-label"
          >
            <Checkbox.Indicator className={styles.checkboxIndicator}>
              <IconCheck size={14} aria-hidden="true" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          <label id="orbit-done-label" htmlFor="orbit-done">
            Done
          </label>
        </span>
      </div>
      <div className={styles.detailsTools}>
        <button type="button" className={styles.toolButton} onClick={() => actions.edit(task.id)}>
          <IconPencil size={15} aria-hidden="true" /> Edit
        </button>
        <button type="button" className={styles.toolButton} onClick={() => actions.move(task)}>
          <IconArrowsMove size={15} aria-hidden="true" /> {task.startMin === null ? "Place" : "Move"}
        </button>
        {task.startMin !== null && (
          <button type="button" className={styles.toolButton} onClick={() => actions.unschedule(task)}>
            <IconArrowBackUp size={15} aria-hidden="true" /> Unschedule
          </button>
        )}
        <button type="button" className={styles.toolButtonDanger} onClick={() => actions.remove(task)}>
          <IconTrash size={15} aria-hidden="true" /> Remove
        </button>
      </div>
    </section>
  )
}

function Agenda({
  tasks,
  selectedId,
  now,
  focus,
  onSelect,
}: {
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly now: number | null
  readonly focus: FocusState | null
  readonly onSelect: (id: string) => void
}) {
  return (
    <section className={styles.agenda} aria-labelledby="orbit-agenda-title">
      <h2 id="orbit-agenda-title" className={styles.sectionTitle}>
        In orbit today <span className={styles.count}>{tasks.length}</span>
      </h2>
      <ol className={styles.agendaList}>
        {tasks.map((task) => {
          const start = task.startMin ?? 0
          const live = focus?.taskId === task.id
          return (
            <li key={task.id}>
              <button
                type="button"
                className={styles.agendaItem}
                data-selected={selectedId === task.id || undefined}
                data-done={task.done || undefined}
                aria-current={selectedId === task.id ? "true" : undefined}
                onClick={() => onSelect(task.id)}
              >
                <span className={styles.agendaTime}>{formatClock(start, "24h")}</span>
                <span className={styles.dot} style={{ background: TAG_COLOR[task.tag] }} aria-hidden="true" />
                <span className={styles.agendaTitle}>
                  {task.title}
                  {task.done && <span className={styles.srOnly}>, done</span>}
                </span>
                {live ? (
                  <span className={styles.agendaLive}>
                    {now === null ? "" : formatTimer(Math.max(0, taskRemainingMs(task, focus, now)))}
                  </span>
                ) : (
                  <span className={styles.agendaDur}>{formatDurationShort(task.durationMin)}</span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Legend() {
  return (
    <ul className={styles.legend} aria-label="Colors">
      {(Object.keys(TAG_COLOR) as (keyof typeof TAG_COLOR)[]).map((tag) => (
        <li key={tag}>
          <span className={styles.dot} style={{ background: TAG_COLOR[tag] }} aria-hidden="true" />
          {TAG_LABEL[tag]}
        </li>
      ))}
      <li>
        <span className={styles.goldLine} aria-hidden="true" />
        Focus trace
      </li>
    </ul>
  )
}

/* ------------------------------------------------------------------ */

const SUMMARY = summarizeWeek(REVIEW_WEEK)
const MAX_PLANNED = Math.max(...REVIEW_WEEK.map((d) => Math.max(d.plannedMin, d.focusedMin)))

function WeekReview() {
  const [pinned, setPinned] = useState<number | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const highlight = hovered ?? pinned
  const s = SUMMARY
  const focusedPct = Math.round(s.focusRatio * 100)

  return (
    <div className={styles.week}>
      <section className={styles.weekStats} aria-labelledby="orbit-week-title">
        <h2 id="orbit-week-title" className={styles.weekHeading}>
          Last week
        </h2>
        <p className={styles.weekLede}>
          {formatDuration(s.focusedMin)} focused against {formatDuration(s.plannedMin)} planned.
        </p>
        <Meter.Root value={Math.min(100, focusedPct)} max={100} className={styles.meter}>
          <div className={styles.meterHead}>
            <Meter.Label className={styles.meterLabel}>Plan kept</Meter.Label>
            <span className={styles.meterValue}>{focusedPct}%</span>
          </div>
          <Meter.Track className={styles.meterTrack}>
            <Meter.Indicator className={styles.meterIndicator} />
          </Meter.Track>
        </Meter.Root>
        <dl className={styles.statGrid}>
          <Stat label="Focused" value={formatDurationShort(s.focusedMin)} delta={s.delta.focusedMin} />
          <Stat label="Planned" value={formatDurationShort(s.plannedMin)} delta={s.delta.plannedMin} />
          <Stat label="Tasks done" value={`${s.tasksDone}/${s.tasksPlanned}`} delta={s.delta.tasksDone} />
          <Stat label="Sessions" value={String(s.sessions)} note={`longest ${formatDurationShort(s.longestBlockMin)}`} />
        </dl>
        <p className={styles.weekDeltaNote}>Changes compare with the week before.</p>
        <div className={styles.weekBest}>
          <p className={styles.detailsEyebrow}>Brightest day</p>
          <p className={styles.weekBestDay}>{s.bestDay.dayLong}</p>
          <p className={styles.detailsNotes}>{s.bestDay.note}</p>
        </div>
        <h3 className={styles.subheading}>Where the focus went</h3>
        <ul className={styles.tagBars}>
          {s.byTag.map(({ tag, minutes }) => (
            <li key={tag} className={styles.tagBar}>
              <span className={styles.tagBarLabel}>
                <span className={styles.dot} style={{ background: TAG_COLOR[tag] }} aria-hidden="true" />
                {TAG_LABEL[tag]}
              </span>
              <span className={styles.tagBarTrack} aria-hidden="true">
                <span
                  className={styles.tagBarFill}
                  style={{ width: `${(minutes / (s.byTag[0]?.minutes ?? 1)) * 100}%`, background: TAG_COLOR[tag] }}
                />
              </span>
              <span className={styles.tagBarValue}>{formatDurationShort(minutes)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.dialColumn}>
        <WeekDial
          days={REVIEW_WEEK}
          highlight={highlight}
          center={
            <div className={styles.readout}>
              <p className={styles.readoutEyebrow}>
                {highlight !== null ? REVIEW_WEEK[highlight]?.dayLong : "Seven orbits"}
              </p>
              <p className={styles.readoutClock}>
                {formatDurationShort(highlight !== null ? (REVIEW_WEEK[highlight]?.focusedMin ?? 0) : s.focusedMin)}
              </p>
              <p className={styles.readoutSub}>
                {highlight !== null
                  ? `of ${formatDurationShort(REVIEW_WEEK[highlight]?.plannedMin ?? 0)} planned`
                  : `${formatDelta(s.delta.focusedMin)} vs the week before`}
              </p>
            </div>
          }
        />
        <p className={styles.weekCaption}>Monday is the innermost ring, Sunday the outermost.</p>
      </div>

      <section className={styles.weekDays} aria-labelledby="orbit-days-title">
        <h2 id="orbit-days-title" className={styles.sectionTitle}>
          Day by day
        </h2>
        <ol className={styles.dayList}>
          {REVIEW_WEEK.map((day, index) => {
            const isBest = day.day === s.bestDay.day
            return (
              <li key={day.day}>
                <button
                  type="button"
                  className={styles.dayRow}
                  aria-pressed={pinned === index}
                  data-active={highlight === index || undefined}
                  onClick={() => setPinned((p) => (p === index ? null : index))}
                  onMouseEnter={() => setHovered(index)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(index)}
                  onBlur={() => setHovered(null)}
                >
                  <span className={styles.dayName}>
                    {day.day}
                    {isBest && <span className={styles.bestStar}> ✦</span>}
                  </span>
                  <span className={styles.dayBars} aria-hidden="true">
                    <span className={styles.dayPlanned} style={{ width: `${(day.plannedMin / MAX_PLANNED) * 100}%` }} />
                    <span className={styles.dayFocused} style={{ width: `${(day.focusedMin / MAX_PLANNED) * 100}%` }} />
                  </span>
                  <span className={styles.dayNumbers}>
                    {formatDurationShort(day.focusedMin)}
                    <span className={styles.dayOf}> / {formatDurationShort(day.plannedMin)}</span>
                  </span>
                  <span className={styles.dayTasks}>
                    {day.tasksDone}/{day.tasksPlanned} tasks
                  </span>
                  <span className={styles.dayNote}>{day.note}</span>
                  <span className={styles.srOnly}>
                    {`${day.dayLong}: ${formatDuration(day.focusedMin)} focused of ${formatDuration(day.plannedMin)} planned, ${day.tasksDone} of ${day.tasksPlanned} tasks done.`}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}

function Stat({
  label,
  value,
  delta,
  note,
}: {
  readonly label: string
  readonly value: string
  readonly delta?: number
  readonly note?: string
}) {
  return (
    <div className={styles.stat}>
      <dt className={styles.statLabel}>{label}</dt>
      <dd className={styles.statValue}>{value}</dd>
      <dd className={styles.statDelta} data-trend={delta === undefined ? undefined : delta >= 0 ? "up" : "down"}>
        {delta === undefined ? note : formatDelta(delta)}
      </dd>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function Toasts() {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={styles.toastViewport}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={styles.toast}>
            <Toast.Content className={styles.toastContent}>
              <div className={styles.toastText}>
                <Toast.Title className={styles.toastTitle} />
                <Toast.Description className={styles.toastDescription} />
              </div>
              <Toast.Action className={styles.toastAction} />
              <Toast.Close className={styles.iconButton} aria-label="Dismiss">
                <span aria-hidden="true">×</span>
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}
