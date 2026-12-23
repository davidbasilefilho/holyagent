"use client"

import { Button } from "@base-ui/react/button"
import { Slider } from "@base-ui/react/slider"
import {
  IconArrowBackUp,
  IconArrowsVertical,
  IconBottle,
  IconCheck,
  IconCurrentLocation,
  IconGrain,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useLayoutEffect, useRef } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { type CategoryId, categoryName, DAY_START, MAX_MINUTES, STEP } from "../../tide/data"
import { FocusButtons, SpeedButton } from "../../tide/focus-buttons"
import { Placer } from "../../tide/placer"
import {
  clock,
  countdown,
  dayMonth,
  isScheduled,
  length,
  remaining,
  span,
  weekday,
} from "../../tide/plan"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { Toasts, useToasts } from "../../tide/toasts"
import { usePlanner } from "../../tide/use-planner"
import { useTide, useToday, useView } from "../../tide/use-tide"
import { fonts } from "./fonts"
import { Jar, pebblesOf } from "./jar"
import { Pebble, vars } from "./pebble"
import { HOUR, Stream, timeAt } from "./stream"
import { Week } from "./week"

import s from "./vision.module.css"

const skin = `${fonts} ${s.skin}`

/** The four parts in the order they lie beside each other, left to right. */
const PARTS = [
  { id: "pile", name: "Pile", icon: IconGrain },
  { id: "stream", name: "Stream", icon: IconRipple },
  { id: "jar", name: "Jar", icon: IconBottle },
  { id: "week", name: "Week", icon: IconStack2 },
] as const

type Part = (typeof PARTS)[number]["id"]

const SPRING =
  "linear(0, 0.3 9%, 0.82 21%, 1.05 30%, 1.11 38%, 1.07 48%, 0.99 62%, 0.98 70%, 1 100%)"

const locate = (x: number, y: number) => {
  const time = timeAt(x, y)
  if (time !== null) return time
  const pile = document.querySelector("[data-pile]")
  if (pile === null || getComputedStyle(pile).visibility === "hidden") return null
  const box = pile.getBoundingClientRect()
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom ? "waiting" : null
}

/** Lets the pebbles that stay in the pile roll into the room a neighbour left. */
const useShift = (order: string) => {
  const list = useRef<HTMLUListElement | null>(null)
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const items = [...(list.current?.children ?? [])]
    const before = places.current
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const after = new Map<string, number>()
    for (const item of items) {
      if (!(item instanceof HTMLElement)) continue
      const id = item.dataset["flip"] ?? ""
      const top = item.offsetTop
      const old = before.get(id)
      after.set(id, top)
      if (old !== undefined && old !== top && !calm)
        item.animate({ translate: [`0 ${old - top}px`, "0 0"] }, { duration: 620, easing: SPRING })
    }
    places.current = after
  }, [order])
  return list
}

/** The size of a new pebble, set by growing one. */
const SizeControl = ({
  minutes,
  category,
  change,
}: {
  readonly minutes: number
  readonly category: CategoryId
  readonly change: (minutes: number) => void
}) => (
  <Slider.Root
    className={s.size}
    value={minutes}
    min={STEP}
    max={MAX_MINUTES}
    step={STEP}
    onValueChange={(value) => change(value)}
  >
    <div className={s.sizeHead}>
      <Slider.Label className="tf-label">Size</Slider.Label>
      <span>{length(minutes)}</span>
    </div>
    <div className={s.sample} aria-hidden="true">
      <span>
        <Pebble id="sample" category={category} minutes={minutes} />
      </span>
    </div>
    <Slider.Control className={s.slider}>
      <Slider.Track className={s.groove}>
        <Slider.Indicator className={s.grown} />
        <Slider.Thumb className={s.thumb} getAriaValueText={(_, value) => length(value)} />
      </Slider.Track>
    </Slider.Control>
  </Slider.Root>
)

/** Vision 5, Pebbles and Jar: a pile, a stream, a jar and the stacks of last week, side by side. */
export const Vision = ({ builtOn }: { readonly builtOn: string }) => {
  const toasts = useToasts()
  const tide = useTide(toasts.notify)
  const today = useToday(builtOn)
  const [view, setView] = useView<Part>(["stream", "pile", "jar", "week"])
  const editor = useEditor()
  const planner = usePlanner(tide, {
    locate,
    reach: 30,
    settle: { duration: 640, easing: SPRING },
    scroller: "[data-scroller]",
    onPick: () => setView("stream"),
  })
  const { current, selected, timer } = tide
  const { preview } = planner
  const detail = selected ?? current
  const pile = useShift(tide.waiting.map(({ id }) => id).join())
  const scroller = useRef<HTMLDivElement | null>(null)
  const active = PARTS.findIndex(({ id }) => id === view)
  const jar = current === undefined ? undefined : pebblesOf(current)

  const toNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    if (element === null) return
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
    element.scrollTo({
      top: ((tide.now - DAY_START) / 60) * HOUR - element.clientHeight * 0.2,
      behavior: calm ? "auto" : behavior,
    })
  }

  useEffect(() => {
    toNow("instant")
    // The stream opens at the present once; from then on only the person moves it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const part = (id: Part) => {
    const index = PARTS.findIndex((other) => other.id === id)
    return {
      "data-part": id,
      "data-shown": view === id || undefined,
      style: vars({ "--away": index - active }),
    }
  }

  return (
    <div
      className={`${s.root} ${skin}`}
      data-view={view}
      style={vars({ "--tick": `${tide.tick}ms` })}
    >
      <header className={s.header}>
        <h1>
          {weekday(today)} <span>{dayMonth(today)}</span>
        </h1>
        <p className={s.tally}>
          <b>{length(tide.today.focused)}</b> focused of {length(tide.today.planned)},{" "}
          {tide.today.done} of {tide.today.total} done
        </p>
        <Button className={s.primary} data-focus-fallback onClick={editor.add}>
          <IconPlus aria-hidden="true" size={20} stroke={3} />
          Add pebble
        </Button>
      </header>

      <main className={s.main}>
        <section
          className={`${s.panel} ${s.pile}`}
          data-pile
          data-over={planner.overWaiting || undefined}
          aria-labelledby="pile-title"
          {...part("pile")}
        >
          <div className={s.head}>
            <h2 id="pile-title">Pile</h2>
            <span className={s.number}>{tide.waiting.length}</span>
          </div>
          {tide.waiting.length === 0 ? (
            <p className={s.empty}>
              The pile is empty. Add a pebble, or lift one out of the stream.
            </p>
          ) : (
            <ul ref={pile}>
              {tide.waiting.map((task) => (
                <li
                  key={task.id}
                  data-flip={task.id}
                  data-done={task.done || undefined}
                  data-lifted={preview?.task.id === task.id || undefined}
                >
                  <button
                    type="button"
                    data-focus={task.id}
                    aria-pressed={selected?.id === task.id}
                    onClick={() => tide.select(task.id)}
                    {...planner.grip(task)}
                  >
                    <Pebble
                      id={task.id}
                      category={task.category}
                      minutes={task.minutes}
                      done={task.done}
                    />
                    <span className={s.label}>
                      <b>{task.title}</b>
                      <span>
                        {length(task.minutes)}
                        <span className="sr-only">
                          , {categoryName(task.category)}
                          {task.done && ", done"}
                        </span>
                      </span>
                    </span>
                  </button>
                  <Button
                    className={s.set}
                    aria-label={`Set down ${task.title}`}
                    title="Set down in the stream"
                    onClick={() => planner.place(task.id)}
                  >
                    <IconRipple aria-hidden="true" size={20} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          className={`${s.panel} ${s.stream}`}
          aria-labelledby="stream-title"
          {...part("stream")}
        >
          <div className={s.head}>
            <h2 id="stream-title">Today’s stream</h2>
            <Button className={s.soft} onClick={() => toNow("smooth")}>
              <IconCurrentLocation aria-hidden="true" size={18} />
              Now
            </Button>
          </div>
          <div className={s.scroller} data-scroller ref={scroller}>
            <Stream tide={tide} planner={planner} />
          </div>
        </section>

        <section className={`${s.panel} ${s.jar}`} aria-labelledby="jar-title" {...part("jar")}>
          <div className={s.head}>
            <h2 id="jar-title">Jar</h2>
            <SpeedButton tide={tide} className={s.soft ?? ""} />
          </div>
          {current === undefined || jar === undefined ? (
            <p className={s.empty}>Every pebble is finished. Add one to fill the jar again.</p>
          ) : (
            <>
              <Jar key={current.id} task={current} running={timer?.running ?? false} />
              <div className={s.reading}>
                <p className={s.timer} role="timer" aria-label="Time left">
                  {countdown(remaining(current))}
                </p>
                <p className={s.what}>{current.title}</p>
                <p>
                  {timer?.running
                    ? `Full at ${clock(tide.now + remaining(current) / 60)}`
                    : timer === null
                      ? "Not running"
                      : "Paused"}
                  , {jar.settled} of {jar.count} pebbles in
                </p>
              </div>
              <div className={s.controls}>
                <FocusButtons
                  tide={tide}
                  task={current}
                  main={s.primary ?? ""}
                  stop={s.soft ?? ""}
                />
              </div>
            </>
          )}
          {detail !== undefined && (
            <section className={s.detail} aria-label="Chosen pebble">
              {detail.id !== current?.id && (
                <p className={s.other}>
                  <b>{detail.title}</b>
                  <span>
                    {isScheduled(detail)
                      ? span(detail.start, detail.minutes)
                      : `${length(detail.minutes)}, in the pile`}
                  </span>
                </p>
              )}
              <div className={s.actions}>
                {detail.id !== current?.id && (
                  <Button onClick={() => tide.start(detail.id)}>
                    <IconPlayerPlayFilled aria-hidden="true" size={20} />
                    Focus
                  </Button>
                )}
                <Button onClick={() => tide.toggleDone(detail.id)}>
                  <IconCheck aria-hidden="true" size={20} />
                  {detail.done ? "Reopen" : "Done"}
                </Button>
                <Button onClick={() => planner.place(detail.id)}>
                  <IconArrowsVertical aria-hidden="true" size={20} />
                  {detail.start === null ? "Set down" : "Move"}
                </Button>
                {detail.start !== null && (
                  <Button
                    onClick={() => planner.travel(detail.id, () => tide.unschedule(detail.id))}
                  >
                    <IconArrowBackUp aria-hidden="true" size={20} />
                    To pile
                  </Button>
                )}
                <Button onClick={() => editor.edit(detail)}>
                  <IconPencil aria-hidden="true" size={20} />
                  Edit
                </Button>
                <Button onClick={() => tide.remove(detail.id)}>
                  <IconTrash aria-hidden="true" size={20} />
                  Remove
                </Button>
              </div>
            </section>
          )}
        </section>

        <section
          className={s.panel}
          aria-labelledby="week-title"
          // It scrolls and holds no control, so the arrow keys need a way in.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          {...part("week")}
        >
          <div className={s.head}>
            <h2 id="week-title">Past week</h2>
          </div>
          <Week tide={tide} today={today} />
        </section>
      </main>

      <nav className={s.bar} aria-label="Parts of the day">
        {PARTS.map(({ id, name, icon: Icon }) => (
          <a key={id} href={`#${id}`} data-id={id} aria-current={view === id ? "page" : undefined}>
            <Icon aria-hidden="true" size={22} />
            {id === "jar" && tide.active !== undefined ? (
              <span className={s.live}>
                <span className="sr-only">Jar </span>
                {countdown(remaining(tide.active))}
              </span>
            ) : (
              name
            )}
          </a>
        ))}
      </nav>

      {planner.dragged !== undefined && (
        <div ref={planner.ghost} className={s.ghost} aria-hidden="true">
          <div>
            <Pebble
              id={planner.dragged.id}
              category={planner.dragged.category}
              minutes={planner.dragged.minutes}
            />
          </div>
        </div>
      )}
      <Placer planner={planner} skin={skin} />
      <TaskDialog
        tide={tide}
        editor={editor}
        skin={skin}
        mark={(category) => <CategoryIcon category={category} />}
        lengthControl={(control) => <SizeControl {...control} />}
      />
      <Toasts toasts={toasts} skin={skin} />
    </div>
  )
}
