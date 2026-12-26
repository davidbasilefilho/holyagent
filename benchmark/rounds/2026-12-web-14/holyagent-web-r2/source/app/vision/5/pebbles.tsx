"use client"

import { Button } from "@base-ui/react/button"
import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import {
  IconBottle,
  IconCalendarWeek,
  IconPlayerTrackNextFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  type TablerIcon,
} from "@tabler/icons-react"
import Link from "next/link"
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { taskActions } from "../../tide/actions"
import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, type Task } from "../../tide/data"
import { Announcer, Messages, PlacingBar, Providers } from "../../tide/parts"
import { reading, subject, sum, timerWords, waiting, weekOf } from "../../tide/state"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { length, month, span, timer, weekday } from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import { gliding, useTide } from "../../tide/use-tide"
import { Jar } from "./jar"
import { Pebble } from "./pebble"
import { downstream, minuteDown, Stream } from "./stream"
import { WeekStacks } from "./week-stacks"

import styles from "./pebbles.module.css"

const MOVES = { place: "Set in the stream", move: "Move", back: "Back to the pile" }

type View = "pile" | "stream" | "jar" | "week"

const VIEWS: ReadonlyArray<{
  readonly id: View
  readonly name: string
  readonly Icon: TablerIcon
}> = [
  { id: "pile", name: "Pile", Icon: IconStack2 },
  { id: "stream", name: "Stream", Icon: IconRipple },
  { id: "jar", name: "Jar", Icon: IconBottle },
  { id: "week", name: "Week", Icon: IconCalendarWeek },
]

const NARROW = "(max-width: 719px)"

/** Whether the four views are apart, one at a time. */
const useNarrow = () =>
  useSyncExternalStore(
    (notify) => {
      const query = matchMedia(NARROW)
      query.addEventListener("change", notify)
      return () => query.removeEventListener("change", notify)
    },
    () => matchMedia(NARROW).matches,
    () => false,
  )

const SPRING = "linear(0, 0.4 10%, 0.9 21%, 1.09 31%, 1.12 37%, 1.05 50%, 0.99 62%, 0.985 70%, 1)"

/** Lets the items of a list slide to their new places when one leaves or joins. */
const useShift = (list: React.RefObject<HTMLElement | null>) => {
  const tops = useRef(new Map<Element, number>())
  useLayoutEffect(() => {
    if (list.current === null) return
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    const next = new Map<Element, number>()
    for (const item of list.current.children) {
      if (!(item instanceof HTMLElement)) continue
      const top = item.offsetTop
      const before = tops.current.get(item)
      next.set(item, top)
      if (!still && before !== undefined && before !== top)
        item.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], {
          duration: 520,
          easing: SPRING,
        })
    }
    tops.current = next
  })
}

/** Vision 5: every task a pebble, the day a stream and the timer a jar. */
export function Pebbles({ font }: { readonly font: string }) {
  return (
    <Providers fonts={font}>
      <Page font={font} />
      <Messages className={styles.messages} toastClass={styles.message} />
    </Providers>
  )
}

function Page({ font }: { readonly font: string }) {
  const tide = useTide()
  const { state, today } = tide
  const [view, setView] = useState<View>("stream")
  const [open, setOpen] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>({ open: false })
  const narrow = useNarrow()
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLUListElement>(null)
  useShift(pile)

  const placer = usePlacing({
    tide,
    rule: "snap",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const water = track.current?.getBoundingClientRect()
      if (box === undefined || water === undefined) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return minuteDown(y - water.top)
    },
    scroller: () => scroller.current,
    reveal: (start) => {
      const box = scroller.current
      if (box === null) return
      const y = downstream(start)
      if (y < box.scrollTop + 30 || y > box.scrollTop + box.clientHeight - 220)
        box.scrollTo({ top: y - box.clientHeight / 3, behavior: gliding() })
    },
    onLift: () => {
      setOpen(null)
      setView("stream")
    },
    onPlaced: setSelected,
  })

  const showNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    box?.scrollTo({ top: downstream(state.now / 60) - box.clientHeight * 0.3, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    showNow("instant")
  })

  const tasks = waiting(state.tasks)
  const left = tasks.filter((task) => !task.done)
  const focus = subject(state, selected)
  const away = (id: View) => narrow && view !== id

  /** The button of a pebble, which opens a card with everything that can be done to it. */
  const withCard = (task: Task, className: string | undefined, children: ReactNode) => (
    <Popover.Root
      open={open === task.id}
      onOpenChange={(next) => {
        setOpen(next ? task.id : null)
        if (next) setSelected(task.id)
      }}
    >
      <Popover.Trigger data-task={task.id} className={className}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} collisionPadding={12} style={{ zIndex: 50 }}>
          <Popover.Popup
            className={styles.popup}
            // The bar that places the pebble takes the focus itself.
            finalFocus={() => document.querySelector<HTMLElement>("[data-place-here]") ?? true}
          >
            <Popover.Title className={styles.popupTitle}>{task.title}</Popover.Title>
            <Popover.Description>
              {categoryName(task.category)},{" "}
              {task.start === null ? length(task.minutes) : span(task.start, task.minutes)}
              {task.done ? ", done" : ""}
            </Popover.Description>
            <ul>
              {taskActions({
                tide,
                placer,
                task,
                words: MOVES,
                onEdit: (edited) => setEditing({ open: true, task: edited }),
              }).map(({ id, label, Icon, run }) => (
                <li key={id}>
                  <Button
                    onClick={() => {
                      setOpen(null)
                      run()
                    }}
                  >
                    <Icon size={18} stroke={2.2} aria-hidden="true" />
                    {label}
                  </Button>
                </li>
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )

  return (
    <main className={`${font} ${styles.page}`}>
      <header className={styles.header}>
        <Link href="/" prefetch={false} className={styles.home} aria-label="Tide, all five visions">
          Tide
        </Link>
        <h1>
          {weekday(today)}, {today.getDate()} {month(today)}
        </h1>
        <Toggle
          className={styles.soft}
          pressed={tide.fast}
          onPressedChange={tide.setFast}
          aria-label="60× time: one minute passes each second"
        >
          <IconPlayerTrackNextFilled size={16} aria-hidden="true" />
          60× time
        </Toggle>
      </header>

      <div className={styles.window}>
        <div
          className={styles.views}
          style={
            {
              "--view": VIEWS.findIndex(({ id }) => id === view),
            } as React.CSSProperties
          }
        >
          <section
            className={styles.tray}
            aria-labelledby="pile-title"
            data-waiting=""
            data-back={placer.current?.back || undefined}
            inert={away("pile")}
          >
            <div className={styles.head}>
              <h2 id="pile-title">Pile</h2>
              <Button
                className={styles.soft}
                onClick={() => setEditing({ open: true })}
                data-fallback=""
              >
                <IconPlus size={18} stroke={2.5} aria-hidden="true" />
                Add
                <span className="sr-only"> a task</span>
              </Button>
            </div>
            <p className={styles.sum}>
              {left.length === 0
                ? "The pile is gone. Drop a pebble here to take it out of the stream."
                : `${left.length} waiting, ${length(sum(left.map((task) => task.minutes)))} in all.`}
            </p>
            <ul className={styles.pile} ref={pile}>
              {tasks.map((task) => (
                <li
                  key={task.id}
                  data-done={task.done || undefined}
                  data-lifted={placer.current?.id === task.id || undefined}
                  onPointerDown={task.done ? undefined : placer.grab(task)}
                >
                  {withCard(
                    task,
                    styles.loose,
                    <>
                      <span className={styles.seat}>
                        <Pebble
                          minutes={task.minutes}
                          category={task.category}
                          seed={task.number}
                          done={task.done}
                        />
                      </span>
                      <span className={styles.card}>
                        <strong>{task.title}</strong>
                        <small>
                          <span className="sr-only">, {categoryName(task.category)}, </span>
                          {length(task.minutes)}
                          {task.done ? ", done" : ""}
                        </small>
                      </span>
                    </>,
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.day} aria-labelledby="stream-title" inert={away("stream")}>
            <div className={styles.head}>
              <h2 id="stream-title">Today’s stream</h2>
              <Button className={styles.soft} onClick={() => showNow(gliding())}>
                Now
              </Button>
            </div>
            <div className={styles.scroller} ref={scroller}>
              <Stream state={state} placer={placer} track={track} wrap={withCard} />
            </div>
            <PlacingBar placer={placer} className={styles.placing} verb="Drop here" />
          </section>

          <div className={styles.jarView} inert={away("jar")}>
            <Jar tide={tide} task={focus} />
          </div>

          {/* The week scrolls on a small screen, so it takes the keyboard's focus. */}
          <section
            className={styles.week}
            aria-labelledby="week-title"
            inert={away("week")}
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <WeekStacks days={weekOf(state.tasks, today)} />
          </section>
        </div>
      </div>

      <nav className={styles.bar} aria-label="Views">
        {VIEWS.map(({ id, name, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            <Icon size={24} aria-hidden="true" />
            {id === "jar" && state.activeId !== null && focus !== undefined ? (
              <>
                <span className="sr-only">Jar, </span>
                {timer(reading(focus).left)}
              </>
            ) : (
              name
            )}
          </button>
        ))}
      </nav>

      <div ref={placer.ghost} className={styles.ghost} hidden={!placer.dragging} aria-hidden="true">
        {placer.task === undefined ? null : (
          <p>
            <Pebble
              minutes={placer.task.minutes}
              category={placer.task.category}
              seed={placer.task.number}
            />
            <strong>{placer.task.title}</strong>
          </p>
        )}
      </div>
      <TaskDialog
        key={`${editing.task?.id ?? "new"}-${editing.open}`}
        editing={editing}
        onClose={() => setEditing({ ...editing, open: false })}
        tide={tide}
        classes={styles}
        mark={(category) => <CategoryIcon category={category} />}
      />
      <Announcer placer={placer} timer={timerWords(state)} />
    </main>
  )
}
