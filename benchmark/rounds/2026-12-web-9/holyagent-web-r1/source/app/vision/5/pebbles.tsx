"use client"

import { Popover } from "@base-ui/react/popover"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconBottle,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
  IconInbox,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import {
  type FormRequest,
  NoticeRegion,
  PlacingBar,
  TaskDialog,
  Tip,
  useFollow,
} from "../../tide/controls"
import { CATEGORY_NAMES, DAY_END, DAY_START, SLOT, type Task } from "../../tide/data"
import { type DragPoint, prefersReducedMotion, useTaskDrag } from "../../tide/drag"
import { CategoryIcon } from "../../tide/icons"
import { type Placing, usePlacing } from "../../tide/placing"
import { focusSoon, nearestFree, type Planner, usePlanner } from "../../tide/planner"
import { calendarDate, clockTime, duration, span, timer, useToday } from "../../tide/time"
import { useView } from "../../tide/view"
import { Jar } from "./jar"
import { FLOW, Pebble, pebbleSize } from "./pebble"
import { Week } from "./week"

import styles from "./pebbles.module.css"

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]
const TABS: Readonly<Record<View, { readonly name: string; readonly icon: typeof IconInbox }>> = {
  pile: { name: "Pile", icon: IconInbox },
  stream: { name: "Stream", icon: IconRipple },
  jar: { name: "Jar", icon: IconBottle },
  week: { name: "Week", icon: IconStack2 },
}

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)
const LENGTH = (DAY_END - DAY_START) * FLOW
const MIDDLE = 134
const SWAY = 32
const BEND = 330
const BOUNCE = "cubic-bezier(0.3, 1.5, 0.5, 1)"

const fixed = (value: number) => Math.round(value * 10) / 10

/** The middle of the stream at a depth, in pixels from its left. */
const middleAt = (y: number) => fixed(MIDDLE + SWAY * Math.sin((y / BEND) * Math.PI))
const depthOf = (minutes: number) => (minutes - DAY_START) * FLOW

/** The stream as a smooth line down its middle, drawn a little past both ends of the day. */
const COURSE = Array.from({ length: Math.ceil((LENGTH + 80) / 20) + 1 }, (_, index) => {
  const y = -40 + index * 20
  return `${index === 0 ? "M" : "L"}${middleAt(y)} ${y}`
}).join("")

const RIPPLES = Array.from({ length: 24 }, (_, index) => {
  const y = 30 + index * 72
  const x = middleAt(y) + ((index * 29) % 46) - 34
  return `M${fixed(x)} ${y} q8 -6 16 0 t16 0`
}).join("")

type Target = { readonly kind: "slot"; readonly start: number } | { readonly kind: "pile" }

const inside = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** The pebble of a task, or the first one there is, among those that can be seen. */
const pebbleOf = (id: string | null) =>
  [
    ...document.querySelectorAll<HTMLElement>(
      id === null ? "[data-task]" : `[data-task="${CSS.escape(id)}"]`,
    ),
  ].find((element) => element.getClientRects().length > 0)

/** Lets the pebbles of the pile roll to their new places when one leaves or joins. */
const useShift = (list: RefObject<HTMLElement | null>, order: string) => {
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const next = new Map<string, number>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-box]") ?? []) {
      const id = item.dataset["box"] ?? ""
      next.set(id, item.offsetTop)
      const before = places.current.get(id)
      if (before === undefined || before === item.offsetTop || prefersReducedMotion()) continue
      item.animate([{ translate: `0 ${before - item.offsetTop}px` }, { translate: "0 0" }], {
        duration: 480,
        easing: BOUNCE,
      })
    }
    places.current = next
  }, [list, order])
}

export function Pebbles({ builtOn, fonts }: { readonly builtOn: number; readonly fonts: string }) {
  const theme = `${fonts} ${styles.theme}`
  const planner = usePlanner()
  const placing = usePlacing(planner, "skip")
  const [view, open] = useView(VIEWS, "stream")
  const [forward, setForward] = useState(true)
  const [request, setRequest] = useState<FormRequest | null>(null)
  const [menu, setMenu] = useState<{ readonly id: string; readonly open: boolean } | null>(null)
  const today = useToday(builtOn)
  const date = calendarDate(today)
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLElement>(null)
  const list = useRef<HTMLUListElement>(null)
  useShift(list, planner.waiting.map((task) => task.id).join())

  const go = (next: View) => {
    setForward(VIEWS.indexOf(next) >= VIEWS.indexOf(view))
    open(next)
  }

  const scrollTo = (minutes: number, smooth: boolean) => {
    const area = scroller.current
    area?.scrollTo({
      top: depthOf(minutes) - area.clientHeight * 0.3,
      behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
    })
  }
  const toNow = useRef(() => scrollTo(planner.now / 60, false))
  useEffect(() => {
    if (view === "stream") toNow.current()
  }, [view])
  useFollow(placing.held?.start ?? null, (start) => scrollTo(start, true))

  const locate = (point: DragPoint, id: string): Target | null => {
    const task = planner.tasks.find((other) => other.id === id)
    const box = water.current?.getBoundingClientRect()
    if (task === undefined || box === undefined) return null
    if (inside(scroller.current?.getBoundingClientRect(), point.x, point.y)) {
      const wanted = DAY_START + (point.top - box.top) / FLOW
      const start = nearestFree(
        planner.tasks,
        Math.round(wanted / SLOT) * SLOT,
        task.minutes,
        task.id,
      )
      return start === null ? null : { kind: "slot", start }
    }
    if (task.start !== null && inside(pile.current?.getBoundingClientRect(), point.x, point.y))
      return { kind: "pile" }
    return null
  }

  const { drag, ghostRef, begin } = useTaskDrag<Target>({
    locate,
    scroller,
    axis: "y",
    settle: { duration: 520, easing: BOUNCE },
    onStart: () => go("stream"),
    onDrop: (id, target) => {
      if (target?.kind === "slot") planner.schedule(id, target.start)
      else if (target?.kind === "pile") planner.unschedule(id)
    },
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)
  const landing =
    placing.held !== null
      ? { start: placing.held.start, minutes: placing.held.task.minutes }
      : drag?.target?.kind === "slot" && dragged !== undefined
        ? { start: drag.target.start, minutes: dragged.minutes }
        : null

  const place = (id: string) => {
    go("stream")
    placing.begin(id)
  }
  // Whether the action chosen in the menu moves the focus on itself, to a form, a place or the jar.
  const handed = useRef(false)
  const choose = (id: string) => {
    handed.current = false
    planner.select(id)
    setMenu({ id, open: true })
  }

  const { totals, selected } = planner
  const inJar = planner.active ?? selected
  const opened = planner.tasks.find((task) => task.id === menu?.id)

  return (
    <Tooltip.Provider>
      <div className={`${theme} ${styles.page}`} data-view={view} data-forward={forward}>
        <header className={styles.header}>
          <h1>
            {date.weekday} {date.day} {date.month}
          </h1>
          <p>
            {duration(totals.focused)} of {duration(totals.planned)} focused, {totals.done} of{" "}
            {totals.tasks} done
          </p>
          <button type="button" className={styles.add} onClick={() => setRequest({ task: null })}>
            <IconPlus size={20} stroke={2.5} aria-hidden="true" />
            Add task
          </button>
        </header>

        <main className={styles.panes}>
          <section
            className={styles.pile}
            ref={pile}
            aria-labelledby="pebble-pile"
            data-over={drag?.target?.kind === "pile" ? "" : undefined}
          >
            <h2 id="pebble-pile">Pile</h2>
            {planner.waiting.length === 0 ? (
              <p className={styles.hint}>
                The pile is empty. Add a task or bring a pebble back from the stream.
              </p>
            ) : (
              <ul ref={list}>
                {planner.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-box={task.id}
                    data-lifted={drag?.id === task.id ? "" : undefined}
                  >
                    <button
                      type="button"
                      className={styles.piece}
                      data-task={task.id}
                      aria-haspopup="dialog"
                      aria-expanded={menu?.open === true && menu.id === task.id}
                      onPointerDown={(event) => begin(event, task.id, "corner")}
                      onClick={() => choose(task.id)}
                    >
                      <Pebble
                        id={task.id}
                        category={task.category}
                        minutes={task.minutes}
                        done={task.done}
                        scale={0.8}
                      />
                      <span className={styles.tag}>
                        <b>{task.title}</b>
                        <small>{duration(task.minutes)}</small>
                      </span>
                    </button>
                    {!task.done && (
                      <Tip label="Set down in the stream" className={`${theme} ${styles.tip}`}>
                        <button
                          type="button"
                          className={styles.set}
                          aria-label={`Set ${task.title} down in the stream`}
                          onClick={() => place(task.id)}
                        >
                          <IconCalendarPlus size={20} stroke={2} aria-hidden="true" />
                        </button>
                      </Tip>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.stream} aria-labelledby="pebble-stream">
            <div className={styles.head}>
              <h2 id="pebble-stream">Stream</h2>
              <button type="button" onClick={() => scrollTo(planner.now / 60, true)}>
                Now
              </button>
            </div>
            <div className={styles.scroller} ref={scroller}>
              <div className={styles.water} ref={water} style={{ height: LENGTH }}>
                <svg width="280" height={LENGTH} aria-hidden="true">
                  <path className={styles.bank} d={COURSE} />
                  <path className={styles.course} d={COURSE} />
                  <path className={styles.ripples} d={RIPPLES} />
                </svg>
                {HOURS.map((hour) => (
                  <span
                    key={hour}
                    className={styles.hour}
                    style={{ top: depthOf(hour), left: middleAt(depthOf(hour)) - 60 }}
                    aria-hidden="true"
                  >
                    {clockTime(hour)}
                  </span>
                ))}
                <ol>
                  {planner.scheduled.map((task) => (
                    <Resting
                      key={task.id}
                      task={task}
                      planner={planner}
                      lifted={drag?.id === task.id || placing.held?.task.id === task.id}
                      expanded={menu?.open === true && menu.id === task.id}
                      onPress={(event) => begin(event, task.id, "exact")}
                      onChoose={() => choose(task.id)}
                    />
                  ))}
                </ol>
                <div
                  className={styles.present}
                  style={{
                    top: depthOf(planner.now / 60),
                    left: middleAt(depthOf(planner.now / 60)) - 104,
                  }}
                >
                  <span>{clockTime(planner.now / 60)}</span>
                </div>
                {landing !== null && <Landing {...landing} />}
              </div>
            </div>
            <StreamBar placing={placing} />
          </section>

          <section className={styles.jar} aria-labelledby="pebble-jar">
            <h2 id="pebble-jar">Jar</h2>
            <Jar task={inJar} planner={planner} />
          </section>

          <section className={styles.weekPane} aria-labelledby="pebble-week">
            <h2 id="pebble-week">Last week</h2>
            <Week today={today} />
          </section>
        </main>

        <nav className={styles.tabs} aria-label="Views">
          {VIEWS.map((name) => {
            const { name: label, icon: Icon } = TABS[name]
            return (
              <button
                key={name}
                type="button"
                aria-current={view === name ? "page" : undefined}
                onClick={() => go(name)}
              >
                <Icon size={24} stroke={2} aria-hidden="true" />
                <span>
                  {label}
                  {name === "jar" && planner.running && planner.active !== undefined
                    ? ` ${timer(planner.remaining(planner.active))}`
                    : ""}
                </span>
              </button>
            )
          })}
        </nav>

        <Popover.Root
          open={menu?.open === true && opened !== undefined && drag === null}
          onOpenChange={(next) => !next && setMenu((last) => last && { ...last, open: false })}
        >
          <Popover.Portal>
            <Popover.Positioner
              className={theme}
              style={{ zIndex: 45 }}
              sideOffset={10}
              collisionPadding={12}
              anchor={() => pebbleOf(menu?.id ?? "") ?? null}
            >
              <Popover.Popup
                className={styles.menu}
                finalFocus={() =>
                  !handed.current && (pebbleOf(menu?.id ?? "") ?? pebbleOf(null) ?? true)
                }
              >
                {opened !== undefined && (
                  <Actions
                    task={opened}
                    planner={planner}
                    close={() => setMenu({ id: opened.id, open: false })}
                    onStart={() => {
                      handed.current = true
                      planner.start(opened.id)
                      go("jar")
                      focusSoon("[data-timer-main]")
                    }}
                    onPlace={() => {
                      handed.current = true
                      place(opened.id)
                    }}
                    onEdit={() => {
                      handed.current = true
                      setRequest({ task: opened })
                    }}
                  />
                )}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>

        {drag !== null && dragged !== undefined && (
          <div className={styles.ghost} ref={ghostRef} aria-hidden="true">
            <Pebble
              id={dragged.id}
              category={dragged.category}
              minutes={dragged.minutes}
              done={dragged.done}
            />
            <span className={styles.tag}>
              <b>{dragged.title}</b>
            </span>
          </div>
        )}

        <NoticeRegion planner={planner} className={styles.notice} />
        <TaskDialog
          planner={planner}
          request={request}
          onClose={() => {
            if (request?.task) focusSoon(`[data-task="${CSS.escape(request.task.id)}"]`)
            setRequest(null)
          }}
          theme={theme}
          styles={styles}
          mark={(category) => <CategoryIcon category={category} stroke={2} />}
          preview={(draft) => (
            <div className={styles.preview} aria-hidden="true">
              <Pebble
                id={draft.title.slice(0, 1)}
                category={draft.category}
                minutes={draft.minutes}
              />
            </div>
          )}
        />
      </div>
    </Tooltip.Provider>
  )
}

function StreamBar({ placing }: { readonly placing: Placing }) {
  return (
    <PlacingBar
      placing={placing}
      className={styles.placing}
      axis="up and down"
      icons={[
        <IconChevronUp key="up" size={22} stroke={2.25} aria-hidden="true" />,
        <IconChevronDown key="down" size={22} stroke={2.25} aria-hidden="true" />,
      ]}
    />
  )
}

/** Where a pebble of this length lies: its left edge puts its middle in the middle of the water. */
const restAt = (start: number, minutes: number): CSSProperties => {
  const { width, height } = pebbleSize(minutes)
  const top = depthOf(start)
  return {
    top,
    left: fixed(middleAt(top + height / 2) - width / 2),
    height: minutes * FLOW,
  }
}

function Landing({ start, minutes }: { readonly start: number; readonly minutes: number }) {
  const { width, height } = pebbleSize(minutes)
  return (
    <div className={styles.landing} style={restAt(start, minutes)}>
      <i style={{ width, height }} />
      <span className={styles.tag}>
        <small>{clockTime(start)}</small>
      </span>
    </div>
  )
}

function Resting({
  task,
  planner,
  lifted,
  expanded,
  onPress,
  onChoose,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly lifted: boolean
  readonly expanded: boolean
  readonly onPress: (event: React.PointerEvent<Element>) => void
  readonly onChoose: () => void
}) {
  if (task.start === null) return null
  const share = planner.share(task)
  return (
    <li
      className={styles.resting}
      style={restAt(task.start, task.minutes)}
      data-box={task.id}
      data-short={task.minutes < 30 ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-selected={planner.selected?.id === task.id ? "" : undefined}
      data-lifted={lifted ? "" : undefined}
    >
      <button
        type="button"
        data-task={task.id}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        onPointerDown={onPress}
        onClick={onChoose}
      >
        <Pebble id={task.id} category={task.category} minutes={task.minutes} done={task.done} />
        <span className={styles.tag}>
          <b>{task.title}</b>
          <small>
            {clockTime(task.start)}
            <span className={styles.until}> to {clockTime(task.start + task.minutes)}</span>
          </small>
          {!task.done && share > 0 && (
            <i
              className={styles.sip}
              style={{ "--share": share } as CSSProperties}
              aria-hidden="true"
            />
          )}
        </span>
      </button>
    </li>
  )
}

function Actions({
  task,
  planner,
  close,
  onStart,
  onPlace,
  onEdit,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly close: () => void
  readonly onStart: () => void
  readonly onPlace: () => void
  readonly onEdit: () => void
}) {
  const running = planner.running && planner.active?.id === task.id
  const look = { size: 20, stroke: 2, "aria-hidden": true } as const
  const action = (icon: ReactNode, label: string, act: () => void) => (
    <button
      type="button"
      onClick={() => {
        close()
        act()
      }}
    >
      {icon}
      {label}
    </button>
  )
  return (
    <>
      <Popover.Title className={styles.menuTitle}>{task.title}</Popover.Title>
      <Popover.Description>
        {CATEGORY_NAMES[task.category]},{" "}
        {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
      </Popover.Description>
      <div>
        {!task.done &&
          planner.remaining(task) > 0 &&
          (running
            ? action(<IconPlayerPause {...look} />, "Pause", planner.pause)
            : action(<IconPlayerPlay {...look} />, "Start focus", onStart))}
        {action(<IconCheck {...look} />, task.done ? "Not done yet" : "Done", () =>
          planner.toggle(task.id),
        )}
        {!task.done &&
          action(
            task.start === null ? <IconCalendarPlus {...look} /> : <IconArrowsMove {...look} />,
            task.start === null ? "Set down" : "Move",
            onPlace,
          )}
        {task.start !== null &&
          action(<IconArrowBackUp {...look} />, "Back to the pile", () =>
            planner.unschedule(task.id),
          )}
        {action(<IconPencil {...look} />, "Edit", onEdit)}
        {action(<IconTrash {...look} />, "Remove", () => planner.remove(task.id))}
      </div>
    </>
  )
}
