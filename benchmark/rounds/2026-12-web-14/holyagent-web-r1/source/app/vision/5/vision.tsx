"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBottle,
  IconCalendarWeek,
  IconInbox,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
} from "@tabler/icons-react"
import Link from "next/link"
import {
  type ComponentType,
  use,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { Hidden } from "../../tide/controls"
import { TODAY } from "../../tide/data"
import { type DragSurface, type Hold, moveGhost } from "../../tide/drag"
import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  duration,
  type Task,
  totals,
  waiting,
} from "../../tide/model"
import { useArrival, useListFlip } from "../../tide/motion"
import { Tip, TideShell, useLifted, useTaskActions, useTide, useTideStore } from "../../tide/tide"
import { fredoka } from "./fonts"
import { DROP, PebbleButton, PlaceContext } from "./item"
import { JarPanel, SmallTimer } from "./jar"
import { Pebble } from "./pebble"
import { StreamPanel } from "./stream"
import { WeekPanel } from "./week"

import s from "./vision.module.css"

const NARROW = "(max-width: 719px)"
const MIDDLE = "(min-width: 720px) and (max-width: 1239px)"

const VIEWS: ReadonlyArray<{
  readonly id: "tray" | "stream" | "jar" | "week"
  readonly label: string
  readonly icon: ComponentType<{ size: number; "aria-hidden": "true" }>
}> = [
  { id: "tray", label: "Tray", icon: IconInbox },
  { id: "stream", label: "Today", icon: IconRipple },
  { id: "jar", label: "Jar", icon: IconBottle },
  { id: "week", label: "Week", icon: IconCalendarWeek },
]

type View = (typeof VIEWS)[number]["id"]

const viewOf = (value: string | undefined) => VIEWS.find((view) => view.id === value)?.id

/** Where a view lies when another one shows: it slides in from that side. */
const sideOf = (id: View, shown: View) => {
  const order = VIEWS.map((view) => view.id)
  const difference = order.indexOf(id) - order.indexOf(shown)
  return difference === 0 ? "here" : difference < 0 ? "before" : "after"
}

const useMedia = (query: string) =>
  useSyncExternalStore(
    (listen) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", listen)
      return () => media.removeEventListener("change", listen)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )

function Waiting({ task, surface }: { readonly task: Task; readonly surface: DragSurface }) {
  const actions = useTaskActions()
  const place = use(PlaceContext)
  const ref = useRef<HTMLSpanElement>(null)
  const lifted = useLifted(task.id)
  useArrival(ref, task.id, null, DROP)
  return (
    <li className={s.waiting} data-flip={task.id} data-lifted={lifted ? "" : undefined}>
      <PebbleButton task={task} surface={surface} className={s.waitingButton}>
        <span className={s.nest}>
          <Pebble {...task} ref={ref} />
        </span>
        <span className={s.waitingText}>
          <span className={s.name}>{task.title}</span>
          <Hidden>, {categoryName(task.category)}, </Hidden>
          <span className={s.when}>
            {duration(task.minutes)}
            {task.done ? ", done" : ""}
          </span>
        </span>
      </PebbleButton>
      <span className={s.quick}>
        <Tip label="Place in the stream">
          <button
            type="button"
            className={s.round}
            aria-label={`Place ${task.title} in the stream`}
            onClick={() => place(task.id)}
          >
            <IconRipple size={20} aria-hidden="true" />
          </button>
        </Tip>
        <Tip label="Focus now">
          <button
            type="button"
            className={s.round}
            aria-label={`Focus on ${task.title} now`}
            onClick={() => actions.toggleFocus(task.id)}
          >
            <IconPlayerPlay size={20} aria-hidden="true" />
          </button>
        </Tip>
      </span>
    </li>
  )
}

function TrayPanel({
  side,
  aside,
  surface,
}: {
  readonly side: string
  readonly aside: string
  readonly surface: DragSurface
}) {
  const tide = useTideStore()
  const tasks = waiting(useTide((state) => state.tasks))
  const over = useTide((state) => state.placing?.shelf === true)
  const listRef = useRef<HTMLUListElement>(null)
  useListFlip(listRef, tasks.map((task) => task.id).join(), DROP)
  return (
    <section
      className={s.panel}
      data-panel="tray"
      data-side={side}
      data-aside={aside}
      data-shelf=""
      data-over={over ? "" : undefined}
      aria-labelledby="tray-title"
    >
      <div className={s.panelHead}>
        <h2 id="tray-title">Tray</h2>
        <button type="button" className={s.plum} onClick={() => tide.openEditor(null)}>
          <IconPlus size={18} aria-hidden="true" />
          Add
        </button>
      </div>
      <div className={s.trayScroll}>
        {tasks.length === 0 ? (
          <p className={s.empty}>The tray is empty. Add a task, or drag a pebble back here.</p>
        ) : (
          <ul ref={listRef}>
            {tasks.map((task) => (
              <Waiting key={task.id} task={task} surface={surface} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

/** The pebble the pointer carries. */
function Ghost() {
  const placing = useTide((state) => state.placing)
  const task = useTide((state) => state.tasks.find((other) => other.id === state.placing?.id))
  useLayoutEffect(() => moveGhost())
  if (task === undefined || placing?.by !== "pointer") return null
  return <Pebble {...task} done={false} ghost />
}

function Totals() {
  const tasks = useTide((state) => state.tasks)
  const day = totals(
    tasks,
    useTide((state) => state.focus),
  )
  return (
    <p className={s.totals}>
      <strong>{duration(day.planned)}</strong> planned, <strong>{duration(day.focused)}</strong>{" "}
      focused,{" "}
      <strong>
        {day.done} of {day.count}
      </strong>{" "}
      done
    </p>
  )
}

function Page() {
  const tide = useTideStore()
  const middle = useMedia(MIDDLE)
  const [view, setView] = useState<View>("stream")
  /** On a tablet the stream always shows, and one of the others beside it. */
  const [aside, setAside] = useState<View>("tray")
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  const show = (next: View) => {
    setView(next)
    if (next !== "stream") setAside(next)
  }

  const surface: DragSurface = {
    scroller: () => scrollRef.current,
    onLift: () => {
      if (window.matchMedia(NARROW).matches) setView("stream")
    },
    locate: ({ x, y, grabY }: Hold) => {
      const area = scrollRef.current?.getBoundingClientRect()
      const track = trackRef.current?.getBoundingClientRect()
      if (area === undefined || track === undefined) return null
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
      return DAY_START + ((y - grabY - track.top) / track.height) * (DAY_END - DAY_START)
    },
  }

  const place = (id: string) => {
    setView("stream")
    tide.beginPlacing(id)
  }
  const cancelled = () => {
    const { placing, tasks } = tide.get()
    const task = tasks.find((other) => other.id === placing?.id)
    if (task?.start === null && window.matchMedia(NARROW).matches) show("tray")
  }
  const sides = (id: View) => ({ side: sideOf(id, view), aside: sideOf(id, aside) })

  return (
    <PlaceContext value={place}>
      <main className={s.page}>
        <header className={s.header}>
          <Link href="/" prefetch={false} className={s.brand}>
            Tide
          </Link>
          <h1>
            <span className={s.weekday}>{TODAY.weekday} </span>
            <span className={s.weekdayShort} aria-hidden="true">
              {TODAY.short}{" "}
            </span>
            {TODAY.day} {TODAY.month}
          </h1>
          <Totals />
          <SmallTimer />
        </header>
        <div className={s.panels}>
          <TrayPanel {...sides("tray")} surface={surface} />
          <StreamPanel
            side={sideOf("stream", view)}
            surface={surface}
            scrollRef={scrollRef}
            trackRef={trackRef}
            onCancel={cancelled}
          />
          <JarPanel {...sides("jar")} />
          <WeekPanel {...sides("week")} />
        </div>
        <ToggleGroup
          className={s.tabs}
          aria-label="View"
          value={[middle ? aside : view]}
          onValueChange={([value]) => {
            const next = viewOf(value)
            if (next !== undefined) show(next)
          }}
        >
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <Toggle key={id} value={id} className={s.tab} data-view={id}>
              <Icon size={24} aria-hidden="true" />
              {label}
            </Toggle>
          ))}
        </ToggleGroup>
        <Ghost />
      </main>
    </PlaceContext>
  )
}

const mark = (category: CategoryId) => (
  <span className={s.dot} data-category={category}>
    <CategoryIcon category={category} size={14} />
  </span>
)

/** Brief 5, Pebbles and jar: the day as a stream, its tasks as pebbles, the timer as a jar. */
export function PebblesVision() {
  return (
    <TideShell className={`${s.root} ${fredoka.variable}`} mark={mark}>
      <Page />
    </TideShell>
  )
}
