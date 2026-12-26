"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconCheck,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconRotateClockwise2,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import { categoryName, DAY_START, TODAY } from "../../tide/data"
import { type EditorState, Notices, TaskDialog, TaskMenu, useEditor } from "../../tide/parts"
import { focusTask, glideFrom, leaveTask, type Placement, usePlacement } from "../../tide/placement"
import { type Tide, useTide } from "../../tide/store"
import { clock, length, span } from "../../tide/time"
import { Dial } from "./dial"
import { c, mark, minuteOf } from "./look"
import { Week } from "./week"

const SHELF = "the list"

/** The task the ring is turned to, which need not be the one on the timer. */
const chosen = (tide: Tide) => tide.selected ?? tide.focus

interface PanelProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly editor: EditorState
}

function Unscheduled({
  tide,
  placement,
  editor,
  boxRef,
}: PanelProps & { readonly boxRef: React.RefObject<HTMLElement | null> }) {
  return (
    <section
      ref={boxRef}
      className={c["side"]}
      data-side="waiting"
      data-over={placement.placing?.overShelf ? "" : undefined}
      aria-labelledby="waiting-title"
    >
      <h2 id="waiting-title">Unscheduled</h2>
      {tide.waiting.length === 0 ? (
        <p className={c["empty"]}>Every task has its hour. Add a new one to plan more.</p>
      ) : (
        <ul className={c["waiting"]}>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              data-drag=""
              data-block={task.id}
              data-done={task.done ? "" : undefined}
              data-selected={chosen(tide)?.id === task.id ? "" : undefined}
              data-held={placement.placing?.id === task.id ? "" : undefined}
              onPointerDown={placement.lift(task.id)}
            >
              <button
                type="button"
                data-focus={task.id}
                aria-pressed={chosen(tide)?.id === task.id}
                onClick={() => tide.select(task.id)}
              >
                {mark(task.category)}
                <span className={c["name"]}>{task.title}</span>
                <span className={c["hidden"]}>
                  , {categoryName(task.category)}
                  {task.done ? ", done" : ""},{" "}
                </span>
                <span className={c["when"]}>{length(task.minutes)}</span>
              </button>
              <TaskMenu
                tide={tide}
                task={task}
                placement={placement}
                editor={editor}
                c={c}
                shelf={SHELF}
              />
            </li>
          ))}
        </ul>
      )}
      <p className={c["hint"]}>Drag a task onto the ring to give it an hour.</p>
    </section>
  )
}

function Agenda({ tide }: { readonly tide: Tide }) {
  return (
    <section className={c["agenda"]} aria-labelledby="agenda-title">
      <h2 id="agenda-title">Agenda</h2>
      <ol>
        {tide.scheduled.map((task) => (
          <li key={task.id} data-done={task.done ? "" : undefined}>
            <button
              type="button"
              data-focus={task.id}
              aria-pressed={chosen(tide)?.id === task.id}
              onClick={() => tide.select(task.id)}
            >
              <span className={c["when"]}>{clock(task.start)}</span>
              {mark(task.category)}
              <span className={c["name"]}>{task.title}</span>
              {task.done ? <IconCheck aria-label="done" size={16} /> : null}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Details({ tide, placement, editor }: PanelProps) {
  const task = chosen(tide)
  if (task === undefined) return null
  return (
    <section className={c["details"]} aria-labelledby="details-title">
      <h2 id="details-title">{task.title}</h2>
      <dl>
        <div>
          <dt>Category</dt>
          <dd>
            {mark(task.category)}
            {categoryName(task.category)}
          </dd>
        </div>
        <div>
          <dt>On the ring</dt>
          <dd>{task.start === null ? "Not yet" : span(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {length(Math.floor(tide.focusedOf(task) / 60))} of {length(task.minutes)}
          </dd>
        </div>
      </dl>
      <div className={c["detailActions"]}>
        {tide.timed !== undefined && tide.timed.id !== task.id && !task.done ? (
          <button type="button" onClick={() => tide.start(task.id)}>
            <IconPlayerPlay aria-hidden="true" size={18} />
            Focus on this
          </button>
        ) : null}
        <button type="button" onClick={() => tide.toggle(task.id)}>
          <IconCheck aria-hidden="true" size={18} />
          {task.done ? "Reopen" : "Mark done"}
        </button>
        <button type="button" onClick={() => placement.begin(task.id)}>
          <IconRotateClockwise2 aria-hidden="true" size={18} />
          {task.start === null ? "Schedule" : "Move"}
        </button>
        <button type="button" onClick={() => editor.edit(task.id)}>
          <IconPencil aria-hidden="true" size={18} />
          Edit
        </button>
        {task.start === null ? null : (
          <button
            type="button"
            onClick={() => {
              tide.unschedule(task.id)
              focusTask(task.id)
            }}
          >
            <IconArrowBackUp aria-hidden="true" size={18} />
            Unschedule
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            leaveTask(task.id)
            tide.remove(task.id)
          }}
        >
          <IconTrash aria-hidden="true" size={18} />
          Remove
        </button>
      </div>
    </section>
  )
}

/** Nocturne: the waking day as a clock face seen at night. */
export function Vision() {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useState<"day" | "week">("day")
  const ring = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)

  const placement = usePlacement({
    tide,
    policy: "refuse",
    surface: () => ring.current,
    shelf: () => list.current,
    minuteAt: (x, y) => {
      const element = ring.current
      if (element === null) return DAY_START
      const box = element.getBoundingClientRect()
      const across = x - box.left - box.width / 2
      const down = y - box.top - box.height / 2
      const turn = Number(element.dataset["turn"] ?? 0)
      return minuteOf((Math.atan2(across, -down) * 180) / Math.PI - turn)
    },
    onLift: (_id, via) => {
      if (via === "keys" || window.innerWidth < 760)
        ring.current?.scrollIntoView({ block: "nearest" })
    },
    onLand: (id, from) => {
      glideFrom(`[data-side="waiting"] [data-block="${id}"]`, from, {
        duration: 420,
        easing: "ease-in-out",
      })
    },
  })

  return (
    <div className={`${c["theme"]} ${c["page"]}`} data-view={view}>
      <header className={c["head"]}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <p className={c["headNote"]}>
          {length(tide.today.focused)} focused of {length(tide.today.planned)} planned
        </p>
        <ToggleGroup
          className={c["views"]}
          aria-label="View"
          value={[view]}
          onValueChange={(value) => {
            const next = value[0]
            if (next === "day" || next === "week") setView(next)
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <button type="button" className={c["quiet"]} onClick={editor.create}>
          <IconPlus aria-hidden="true" size={18} />
          New task
        </button>
      </header>

      <main key={view} className={c["main"]}>
        {view === "week" ? (
          <Week tide={tide} />
        ) : (
          <div className={c["night"]}>
            <Unscheduled tide={tide} placement={placement} editor={editor} boxRef={list} />
            <Dial tide={tide} placement={placement} ringRef={ring} />
            <div className={c["side"]} data-side="day">
              <Details tide={tide} placement={placement} editor={editor} />
              <Agenda tide={tide} />
            </div>
          </div>
        )}
      </main>

      {placement.placing?.via === "pointer" && placement.task !== undefined ? (
        <div className={c["ghost"]} ref={placement.ghostRef} aria-hidden="true">
          <span data-tone={placement.task.category}>{mark(placement.task.category, 20)}</span>
          {placement.placing.start === null ? placement.task.title : null}
        </div>
      ) : null}
      <Notices tide={tide} c={c} />
      <TaskDialog tide={tide} editor={editor} c={c} mark={mark} shelf={SHELF} />
    </div>
  )
}
