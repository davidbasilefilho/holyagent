"use client"

import { Meter } from "@base-ui/react/meter"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconAnchor,
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTrash,
  IconWaveSine,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { categoryName, DAY_END, DAY_START, HOURS, type Task, TODAY } from "../../tide/data"
import {
  type EditorState,
  LandingControls,
  LandingHandle,
  Notices,
  TaskDialog,
  TaskMenu,
  useEditor,
} from "../../tide/parts"
import {
  focusTask,
  glideFrom,
  leaveTask,
  type Placement,
  prefersStill,
  usePlacement,
} from "../../tide/placement"
import { extend, type Tide, useTide } from "../../tide/store"
import { clock, countdown, length, share, span } from "../../tide/time"
import { c, mark } from "./look"
import { Week } from "./week"

const SHELF = "the shelf"

/** Where a stretch of the day lies on the river, in units of its hour width. */
const along = (start: number, minutes: number): CSSProperties => ({
  left: `calc(var(--hour) * ${(start - DAY_START) / 60})`,
  width: `calc(var(--hour) * ${minutes / 60})`,
})

function River({
  tide,
  placement,
  scrollRef,
  dayRef,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly dayRef: React.RefObject<HTMLDivElement | null>
}) {
  const { placing, task: held } = placement
  return (
    <div className={c["river"]} ref={scrollRef} data-timeline="">
      <div
        className={c["day"]}
        ref={dayRef}
        style={{ width: `calc(var(--hour) * ${(DAY_END - DAY_START) / 60})` }}
      >
        <span
          className={c["anchor"]}
          style={{ left: `calc(var(--hour) * ${(tide.minute - DAY_START) / 60} - var(--lead))` }}
        />
        <div className={c["hours"]} aria-hidden="true">
          {HOURS.slice(0, -1).map((hour) => (
            <span key={hour} style={along(hour * 60, 60)}>
              {hour}:00
            </span>
          ))}
        </div>
        <div className={c["water"]} aria-hidden="true">
          <div className={c["waveBack"]} />
          <div className={c["waveFront"]} />
          <div className={c["body"]}>
            {tide.sessions.map((session) => (
              <div
                key={`${session.taskId}-${session.from}`}
                className={c["deep"]}
                data-running={session.to === null ? "" : undefined}
                style={along(session.from / 60, ((session.to ?? tide.now) - session.from) / 60)}
              />
            ))}
          </div>
        </div>
        <ol className={c["blocks"]}>
          {tide.scheduled.map((task) => (
            <li
              key={task.id}
              className={c["block"]}
              style={along(task.start, task.minutes)}
              data-drag=""
              data-block={task.id}
              data-category={task.category}
              data-short={task.minutes <= 15 ? "" : undefined}
              data-done={task.done ? "" : undefined}
              data-selected={tide.selected?.id === task.id ? "" : undefined}
              data-held={placing?.id === task.id ? "" : undefined}
              onPointerDown={placement.lift(task.id)}
            >
              <button
                type="button"
                data-focus={task.id}
                aria-pressed={tide.selected?.id === task.id}
                onClick={() => tide.select(tide.selected?.id === task.id ? null : task.id)}
              >
                <span className={c["blockIcon"]}>
                  {mark(task.category)}
                  {task.done ? <IconCheck aria-hidden="true" size={16} stroke={2.2} /> : null}
                </span>
                <span className={c["blockTitle"]}>{task.title}</span>
                <span className={c["hidden"]}>
                  , {categoryName(task.category)}, {task.done ? "done, " : ""}
                </span>
                <span className={c["blockSpan"]}>{span(task.start, task.minutes)}</span>
                <span
                  className={c["blockFill"]}
                  aria-hidden="true"
                  style={{ scale: `${share(tide.focusedOf(task) / 60, task.minutes)} 1` }}
                />
              </button>
            </li>
          ))}
        </ol>
        {held !== undefined && placing !== null && placing.start !== null ? (
          placing.via === "keys" ? (
            <LandingHandle
              placement={placement}
              className={c["slot"]}
              style={along(placing.start, held.minutes)}
            >
              <span>{placement.label}</span>
            </LandingHandle>
          ) : (
            <div className={c["slot"]} style={along(placing.start, held.minutes)}>
              <span>{placement.label}</span>
            </div>
          )
        ) : null}
        <div
          className={c["now"]}
          style={{ left: `calc(var(--hour) * ${(tide.minute - DAY_START) / 60})` }}
        >
          <span>
            <span className={c["hidden"]}>Now </span>
            {clock(tide.minute)}
          </span>
        </div>
      </div>
    </div>
  )
}

/** What can be done with the selected block. The row keeps its place when nothing is selected. */
function Actions({
  tide,
  placement,
  editor,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly editor: EditorState
}) {
  const task = tide.selected
  if (placement.placing?.via === "keys")
    return (
      <div className={c["actions"]}>
        <LandingControls placement={placement} c={c} />
      </div>
    )
  if (task === undefined)
    return (
      <div className={c["actions"]}>
        <p className={c["actionsHint"]}>
          Select a block on the river to see what you can do with it.
        </p>
      </div>
    )
  const running = tide.running && tide.timed?.id === task.id
  return (
    <div className={c["actions"]}>
      <p className={c["actionsName"]}>
        <strong>{task.title}</strong>
        <span>{task.start === null ? "Waiting on the shelf" : span(task.start, task.minutes)}</span>
      </p>
      <Toolbar.Root key={task.id} className={c["toolbar"]} aria-label={`Actions for ${task.title}`}>
        <Toolbar.Button className={c["action"]} onClick={() => tide.toggle(task.id)}>
          <IconCheck aria-hidden="true" size={18} />
          {task.done ? "Reopen" : "Done"}
        </Toolbar.Button>
        <Toolbar.Button
          className={c["action"]}
          onClick={() => (running ? tide.pause() : tide.start(task.id))}
        >
          {running ? (
            <IconPlayerPause aria-hidden="true" size={18} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={18} />
          )}
          {running ? "Pause" : "Start focus"}
        </Toolbar.Button>
        <Toolbar.Button className={c["action"]} onClick={() => placement.begin(task.id)}>
          <IconArrowsHorizontal aria-hidden="true" size={18} />
          {task.start === null ? "Schedule" : "Move"}
        </Toolbar.Button>
        <Toolbar.Button
          className={c["action"]}
          disabled={task.start === null}
          onClick={() => {
            tide.unschedule(task.id)
            focusTask(task.id)
          }}
        >
          <IconArrowBackUp aria-hidden="true" size={18} />
          To the shelf
        </Toolbar.Button>
        <Toolbar.Button className={c["action"]} onClick={() => editor.edit(task.id)}>
          <IconPencil aria-hidden="true" size={18} />
          Edit
        </Toolbar.Button>
        <Toolbar.Button
          className={c["action"]}
          onClick={() => {
            leaveTask(task.id)
            tide.remove(task.id)
          }}
        >
          <IconTrash aria-hidden="true" size={18} />
          Remove
        </Toolbar.Button>
      </Toolbar.Root>
    </div>
  )
}

function Chip({
  tide,
  task,
  placement,
  editor,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly placement: Placement
  readonly editor: EditorState
}) {
  return (
    <li
      className={c["chip"]}
      data-drag=""
      data-block={task.id}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      data-selected={tide.selected?.id === task.id ? "" : undefined}
      data-held={placement.placing?.id === task.id ? "" : undefined}
      onPointerDown={placement.lift(task.id)}
    >
      <button
        type="button"
        data-focus={task.id}
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(tide.selected?.id === task.id ? null : task.id)}
      >
        {task.done ? <IconCheck aria-hidden="true" size={18} stroke={2.2} /> : mark(task.category)}
        <span className={c["chipTitle"]}>{task.title}</span>
        <span className={c["hidden"]}>
          , {categoryName(task.category)}, {task.done ? "done, " : ""}
        </span>
        <span className={c["chipLength"]}>{length(task.minutes)}</span>
      </button>
      <TaskMenu tide={tide} task={task} placement={placement} editor={editor} c={c} shelf={SHELF} />
    </li>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const task = tide.focus
  if (task === undefined)
    return (
      <section className={c["focus"]} aria-labelledby="focus-title">
        <h2 id="focus-title" className={c["panelTitle"]}>
          Focus
        </h2>
        <p className={c["empty"]}>The day is done. Add a task when there is more to do.</p>
      </section>
    )
  const timed = tide.timed?.id === task.id
  const running = timed && tide.running
  const left = tide.remainingOf(task)
  const full = share(tide.focusedOf(task) / 60, task.minutes)
  return (
    <section className={c["focus"]} aria-labelledby="focus-title">
      <div className={c["vessel"]} data-running={running ? "" : undefined}>
        <div
          key={task.id}
          className={c["fill"]}
          aria-hidden="true"
          style={{ translate: `${(full - 1) * 100}% 0` }}
        />
        <div className={c["vesselText"]}>
          <h2 id="focus-title" className={c["focusTitle"]}>
            <span className={c["hidden"]}>Focus: </span>
            {task.title}
          </h2>
          <p className={c["focusSpan"]}>
            {mark(task.category)}
            {categoryName(task.category)}
            {task.start === null ? ", waiting on the shelf" : `, ${span(task.start, task.minutes)}`}
          </p>
        </div>
        <div className={c["timer"]} role="timer" aria-label="Time left">
          {countdown(left)}
        </div>
      </div>
      <div className={c["controls"]}>
        <p>
          {length(Math.floor(tide.focusedOf(task) / 60))} of {length(task.minutes)} focused
          {running ? `, full at ${clock((tide.now + left) / 60)}` : timed ? ", paused" : ""}
        </p>
        {task.done ? (
          <button type="button" className={c["quiet"]} onClick={() => tide.toggle(task.id)}>
            Reopen
          </button>
        ) : left <= 0 ? (
          <>
            <button type="button" className={c["quiet"]} onClick={() => extend(tide, task)}>
              Add 15 min
            </button>
            <button type="button" className={c["primary"]} onClick={() => tide.toggle(task.id)}>
              <IconCheck aria-hidden="true" size={20} />
              Mark done
            </button>
          </>
        ) : (
          <>
            <button type="button" className={c["quiet"]} disabled={!timed} onClick={tide.stop}>
              <IconPlayerStop aria-hidden="true" size={20} />
              Stop
            </button>
            <button
              type="button"
              className={c["primary"]}
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? (
                <IconPlayerPause aria-hidden="true" size={20} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={20} />
              )}
              {running ? "Pause" : timed ? "Resume" : "Start focus"}
            </button>
          </>
        )}
      </div>
    </section>
  )
}

/** Tide coming in: the day as a river, with tasks afloat along its hours. */
export function Vision() {
  const tide = useTide()
  const editor = useEditor()
  const [weekOpen, setWeekOpen] = useState(false)
  const river = useRef<HTMLDivElement>(null)
  const day = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const placement = usePlacement({
    tide,
    policy: "nearest",
    axis: "x",
    surface: () => river.current,
    shelf: () => shelf.current,
    scroller: () => river.current,
    minuteAt: (x) => {
      const box = day.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0) return DAY_START
      return DAY_START + ((x - box.left) / box.width) * (DAY_END - DAY_START)
    },
    onLift: () => river.current?.scrollIntoView({ block: "nearest" }),
    onLand: (id, from) => {
      glideFrom(`[data-block="${id}"]`, from, {
        duration: 620,
        easing: "cubic-bezier(.33,0,.15,1)",
      })
    },
  })

  const drift = (behavior: ScrollBehavior, by?: number) => {
    const box = river.current
    if (box === null) return
    const smooth = prefersStill() ? "auto" : behavior
    if (by !== undefined) {
      box.scrollBy({ left: by * box.clientWidth * 0.6, behavior: smooth })
      return
    }
    const hour = (day.current?.clientWidth ?? 0) / ((DAY_END - DAY_START) / 60)
    const lead = Math.min(box.clientWidth * 0.28, 340)
    box.scrollTo({ left: ((tide.minute - DAY_START) / 60) * hour - lead, behavior: smooth })
  }

  // The style sheet opens the river at the present; this does it where a browser cannot.
  useEffect(() => {
    if (river.current?.scrollLeft === 0) drift("auto")
    // Once, when the page opens.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const { today, waiting } = tide

  return (
    <div className={`${c["theme"]} ${c["page"]}`}>
      <header className={c["head"]}>
        <div>
          <h1>
            {TODAY.weekday}, {TODAY.day} {TODAY.month}
          </h1>
          <Meter.Root
            className={c["plan"]}
            value={today.focused}
            max={Math.max(1, today.planned)}
            getAriaValueText={() => `${length(today.focused)} of ${length(today.planned)} focused`}
          >
            <Meter.Track className={c["planTrack"]}>
              <Meter.Indicator className={c["planFill"]} />
            </Meter.Track>
            <Meter.Label className={c["planLabel"]}>
              {length(today.focused)} focused of the {length(today.planned)} planned today
            </Meter.Label>
          </Meter.Root>
        </div>
        <div className={c["headButtons"]}>
          <button type="button" className={c["quiet"]} onClick={() => setWeekOpen(true)}>
            <IconWaveSine aria-hidden="true" size={20} />
            The week
          </button>
          <button type="button" className={c["quiet"]} onClick={editor.create}>
            <IconPlus aria-hidden="true" size={20} />
            New task
          </button>
        </div>
      </header>

      <main>
        <section aria-labelledby="river-title" className={c["riverSection"]}>
          <div className={c["riverHead"]}>
            <h2 id="river-title" className={c["panelTitle"]}>
              The river of today
            </h2>
            <div className={c["riverNav"]}>
              <button type="button" className={c["nav"]} onClick={() => drift("smooth", -1)}>
                <IconChevronLeft aria-hidden="true" size={18} />
                Earlier
              </button>
              <button type="button" className={c["nav"]} onClick={() => drift("smooth")}>
                <IconAnchor aria-hidden="true" size={18} />
                Now
              </button>
              <button type="button" className={c["nav"]} onClick={() => drift("smooth", 1)}>
                Later
                <IconChevronRight aria-hidden="true" size={18} />
              </button>
            </div>
          </div>
          <River tide={tide} placement={placement} scrollRef={river} dayRef={day} />
          <Actions tide={tide} placement={placement} editor={editor} />
        </section>

        <div className={c["below"]}>
          <section
            ref={shelf}
            className={c["shelf"]}
            aria-labelledby="shelf-title"
            data-over={placement.placing?.overShelf ? "" : undefined}
          >
            <h2 id="shelf-title" className={c["panelTitle"]}>
              On the shelf
            </h2>
            {waiting.length === 0 ? (
              <p className={c["empty"]}>
                Nothing waits on the bank. Drag a block here to take it off the river.
              </p>
            ) : (
              <ul className={c["chips"]}>
                {waiting.map((task) => (
                  <Chip
                    key={task.id}
                    tide={tide}
                    task={task}
                    placement={placement}
                    editor={editor}
                  />
                ))}
              </ul>
            )}
          </section>
          <Focus tide={tide} />
        </div>
      </main>

      {placement.placing?.via === "pointer" && placement.task !== undefined ? (
        <div
          className={c["ghost"]}
          data-category={placement.task.category}
          ref={placement.ghostRef}
          aria-hidden="true"
        >
          {mark(placement.task.category)}
          {placement.task.title}
          <span className={c["chipLength"]}>
            {placement.placing.overShelf && placement.task.start !== null
              ? "To the shelf"
              : placement.label || length(placement.task.minutes)}
          </span>
        </div>
      ) : null}
      <Notices tide={tide} c={c} />
      <TaskDialog tide={tide} editor={editor} c={c} mark={mark} shelf={SHELF} />
      <Week tide={tide} open={weekOpen} onOpenChange={setWeekOpen} />
    </div>
  )
}
