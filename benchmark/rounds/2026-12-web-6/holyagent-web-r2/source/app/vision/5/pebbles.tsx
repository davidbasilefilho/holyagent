"use client"

import { Popover } from "@base-ui/react/popover"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, DAY_START, type Task } from "../../tide/data"
import { PlacingBar, usePlacement } from "../../tide/placement"
import { Messages, Stage } from "../../tide/stage"
import { scrollBehavior, useMedia, useTide } from "../../tide/store"
import { TaskDialog, useEditor } from "../../tide/task-form"
import {
  clockTime,
  dayOfMonth,
  length,
  monthName,
  shortDate,
  shortWeekday,
  span,
  timerText,
  weekday,
  weekRange,
} from "../../tide/time"
import { Jar } from "./jar"
import { Pebble } from "./pebble"
import { Stacks } from "./stacks"
import { depthOf, Stream, STREAM_HEIGHT } from "./stream"

import styles from "./pebbles.module.css"

export function PebbleVision() {
  return <Stage className={styles["ground"]} render={(live) => <Pebbles live={live} />} />
}

const VIEWS = [
  { id: "pile", label: "Pile", Icon: IconStack2 },
  { id: "stream", label: "Stream", Icon: IconRipple },
  { id: "jar", label: "Jar", Icon: IconBottle },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const

type View = (typeof VIEWS)[number]["id"]

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

const SPRING = "linear(0, 0.32 10%, 0.92 26%, 1.09 38%, 1.05 50%, 0.985 66%, 1.005 82%, 1)"

/** Lets the pebbles of the pile roll to their new places when one leaves it or comes back. */
const useRolling = (order: string) => {
  const pile = useRef<HTMLUListElement>(null)
  const before = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  useLayoutEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const after = new Map<string, { readonly x: number; readonly y: number }>()
    for (const child of pile.current?.children ?? []) {
      if (!(child instanceof HTMLElement)) continue
      const id = child.dataset["id"] ?? ""
      const place = { x: child.offsetLeft, y: child.offsetTop }
      after.set(id, place)
      const from = before.current.get(id)
      if (calm || from === undefined || (from.x === place.x && from.y === place.y)) continue
      child.animate(
        [{ translate: `${from.x - place.x}px ${from.y - place.y}px` }, { translate: "0 0" }],
        { duration: 560, easing: SPRING },
      )
    }
    before.current = after
  }, [order])
  return pile
}

function Pebbles({ live }: { readonly live: boolean }) {
  const tide = useTide(live)
  const editor = useEditor()
  const narrow = useMedia("(max-width: 719px)")
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [view, setView] = useState<View>("stream")
  const [from, setFrom] = useState<"left" | "right">("right")
  const [opened, setOpened] = useState<{ readonly id: string; readonly open: boolean } | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)
  const pile = useRolling(tide.waiting.map((task) => task.id).join(" "))

  const show = (next: View) => {
    const order = VIEWS.map(({ id }) => id)
    setFrom(order.indexOf(next) < order.indexOf(view) ? "left" : "right")
    setView(next)
  }

  const placement = usePlacement({
    tide,
    scroller,
    centered: true,
    minuteAt: (x, y) => {
      const box = track.current?.getBoundingClientRect()
      if (box === undefined || !within(scroller.current?.getBoundingClientRect(), x, y)) return null
      return DAY_START + ((y - box.top) / STREAM_HEIGHT) * 18 * 60
    },
    pileAt: (x, y) =>
      [...(root?.querySelectorAll("[data-pile]") ?? [])].some((element) =>
        within(element.getBoundingClientRect(), x, y),
      ),
    onLift: () => {
      setOpened((before) => (before === null ? null : { ...before, open: false }))
      if (view !== "stream") show("stream")
    },
  })
  const { draft } = placement

  const float = (minute: number, behavior: ScrollBehavior) => {
    const area = scroller.current
    area?.scrollTo({ top: depthOf(minute) - area.clientHeight * 0.36, behavior })
  }
  const [openedAt] = useState(tide.now)
  const showsStream = !narrow || view === "stream"
  useEffect(() => {
    if (showsStream) float(openedAt, "instant")
  }, [showsStream, openedAt])
  const movedTo = draft?.by === "keys" ? draft.start : null
  useEffect(() => {
    if (movedTo !== null) float(movedTo, scrollBehavior())
  }, [movedTo])

  const { totals, timer, timed, selected } = tide
  const task = tide.byId(opened?.id)
  const open = (picked: Task, element: HTMLElement) => {
    tide.select(picked.id)
    setAnchor(element)
    setOpened({ id: picked.id, open: true })
  }
  const close = () => setOpened((before) => (before === null ? null : { ...before, open: false }))
  const act = (deed: () => void) => () => {
    close()
    deed()
  }
  const openId = opened?.open === true ? opened.id : null

  return (
    <div
      ref={setRoot}
      className={styles["page"]}
      data-from={from}
      data-placing={draft?.by === "keys" ? "" : undefined}
    >
      <header className={styles["header"]}>
        <Link href="/" prefetch={false} className={styles["brand"]}>
          Tide
        </Link>
        <h1>
          {narrow
            ? `${shortWeekday(tide.today)} ${shortDate(tide.today)}`
            : `${weekday(tide.today)}, ${dayOfMonth(tide.today)} ${monthName(tide.today)}`}
        </h1>
        <p>
          {length(totals.focused / 60)} focused of {length(totals.planned)} planned, {totals.done}{" "}
          of {totals.count} done
        </p>
        <button type="button" className={styles["new"]} onClick={editor.add}>
          <IconPlus aria-hidden="true" size={20} stroke={2.5} /> New pebble
        </button>
      </header>

      <main className={styles["main"]}>
        <section
          className={styles["pile"]}
          aria-labelledby="pebble-pile"
          hidden={narrow && view !== "pile"}
          data-pile=""
          data-target={draft?.overPile && draft.task.start !== null ? "" : undefined}
        >
          <h2 id="pebble-pile">Pile</h2>
          {tide.waiting.length === 0 ? (
            <p className={styles["quiet"]}>
              The tray is empty. Drag a pebble out of the stream to let it wait here.
            </p>
          ) : null}
          <ul ref={pile}>
            {tide.waiting.map((waiting, index) => (
              <li
                key={waiting.id}
                data-id={waiting.id}
                data-moving={draft?.task.id === waiting.id ? "" : undefined}
                data-selected={selected?.id === waiting.id ? "" : undefined}
                data-done={waiting.done ? "" : undefined}
                onPointerDown={(event) => placement.carry(event, waiting)}
              >
                <button
                  type="button"
                  className={styles["stone"]}
                  aria-haspopup="dialog"
                  aria-expanded={openId === waiting.id}
                  onClick={(event) => open(waiting, event.currentTarget)}
                >
                  <span className={styles["seat"]}>
                    <Pebble
                      minutes={waiting.duration}
                      category={waiting.category}
                      done={waiting.done}
                      cut={index + 1}
                    />
                  </span>
                  <span className={styles["label"]}>
                    <strong>{waiting.title}</strong>
                    <span>{length(waiting.duration)}</span>
                    <span className={styles["spoken"]}>{categoryName(waiting.category)}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className={styles["grip"]}
                  data-grip=""
                  data-lift={waiting.id}
                  aria-label={`Set ${waiting.title} in the stream`}
                  onClick={() => placement.lift(waiting)}
                >
                  <IconGripVertical aria-hidden="true" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section
          className={styles["stream"]}
          aria-labelledby="pebble-stream"
          hidden={narrow && view !== "stream"}
        >
          <div className={styles["head"]}>
            <h2 id="pebble-stream">Stream</h2>
            <button type="button" onClick={() => float(tide.now, scrollBehavior())}>
              Now {clockTime(tide.now)}
            </button>
          </div>
          <div ref={scroller} className={styles["scroller"]}>
            <Stream
              ref={track}
              tide={tide}
              placement={placement}
              narrow={narrow}
              openId={openId}
              onOpen={open}
            />
          </div>
        </section>

        <section
          className={styles["jar"]}
          aria-labelledby="pebble-jar"
          hidden={narrow && view !== "jar"}
        >
          <h2 id="pebble-jar">Jar</h2>
          <Jar tide={tide} task={timed ?? selected} />
        </section>

        <section
          className={styles["week"]}
          aria-labelledby="pebble-week"
          hidden={narrow && view !== "week"}
        >
          <div className={styles["head"]}>
            <h2 id="pebble-week">Last week</h2>
            <span className={styles["quiet"]}>{weekRange(tide.today)}</span>
          </div>
          <Stacks />
        </section>
      </main>

      <nav className={styles["tabs"]} aria-label="Views">
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            data-pile={id === "pile" ? "" : undefined}
            onClick={() => show(id)}
          >
            <Icon aria-hidden="true" size={22} />
            {label}
            {id === "jar" && timed !== undefined ? ` ${timerText(tide.remainingOf(timed))}` : ""}
          </button>
        ))}
      </nav>

      <Popover.Root open={openId !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <Popover.Portal container={root}>
          <Popover.Positioner
            anchor={anchor}
            side="bottom"
            align="center"
            sideOffset={10}
            collisionPadding={12}
            className={styles["positioner"] ?? ""}
          >
            <Popover.Popup className={styles["popup"] ?? ""} finalFocus={() => anchor}>
              {task === undefined ? null : (
                <>
                  <Popover.Title className={styles["title"] ?? ""}>{task.title}</Popover.Title>
                  <Popover.Description className={styles["quiet"] ?? ""}>
                    {task.start === null
                      ? `${length(task.duration)}, waiting`
                      : span(task.start, task.duration)}
                  </Popover.Description>
                  <div className={styles["actions"]}>
                    {timer?.running === true && timer.taskId === task.id ? null : (
                      <button type="button" onClick={act(() => tide.start(task))}>
                        <IconPlayerPlayFilled aria-hidden="true" size={18} /> Start focus
                      </button>
                    )}
                    <button type="button" onClick={act(() => tide.toggle(task))}>
                      <IconCheck aria-hidden="true" size={18} stroke={2.5} />
                      {task.done ? "Reopen" : "Done"}
                    </button>
                    <button type="button" onClick={act(() => placement.lift(task))}>
                      <IconArrowsMove aria-hidden="true" size={18} />
                      {task.start === null ? "Set in stream" : "Move"}
                    </button>
                    {task.start === null ? null : (
                      <button type="button" onClick={act(() => tide.place(task, null))}>
                        <IconArrowBackUp aria-hidden="true" size={18} /> Back to pile
                      </button>
                    )}
                    <button type="button" onClick={act(() => editor.edit(task))}>
                      <IconPencil aria-hidden="true" size={18} /> Edit
                    </button>
                    <button type="button" onClick={act(() => tide.remove(task))}>
                      <IconTrash aria-hidden="true" size={18} /> Remove
                    </button>
                  </div>
                </>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      <PlacingBar
        placement={placement}
        className={styles["placing"]}
        backLabel="Back to pile"
        dropLabel="Drop it in"
        earlier="Earlier"
        later="Later"
      />
      {draft?.by === "pointer" ? (
        <div ref={placement.ghost} className={styles["ghost"]} aria-hidden="true">
          <div>
            <Pebble minutes={draft.task.duration} category={draft.task.category} cut={1} />
          </div>
          {draft.start === null && !draft.overPile ? null : (
            <b>{draft.start === null ? "Pile" : clockTime(draft.start)}</b>
          )}
        </div>
      ) : null}
      <TaskDialog
        tide={tide}
        editor={editor}
        container={root}
        theme={styles["form"]}
        mark={(category) => <CategoryIcon category={category} />}
        lengths="slider"
        unscheduled="In the pile"
        preview={(minutes, category) => (
          <span className={styles["preview"]}>
            <Pebble minutes={minutes} category={category} />
          </span>
        )}
      />
      <Messages tide={tide} container={root} />
    </div>
  )
}
