"use client"

import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBottle,
  IconCheck,
  IconCurrentLocation,
  IconPlus,
  IconRipple,
  IconStack2,
  IconStackBack,
} from "@tabler/icons-react"
import Link from "next/link"
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"

import type { CategoryId, Task } from "../../tide/data"
import {
  BEST_DAY,
  categoryName,
  DAY_END,
  DAY_START,
  TODAY,
  WEEK,
  WEEK_TOTALS,
} from "../../tide/data"
import { scrollBehavior, useListGlide } from "../../tide/motion"
import {
  CategoryIcon,
  describeTask,
  Digits,
  DragGhost,
  Hidden,
  MiniTimer,
  PlacingBar,
  SpeedToggle,
  type TaskAction,
  taskActions,
  TimerControls,
  Toasts,
} from "../../tide/parts"
import { TaskEditor, useEditor } from "../../tide/task-editor"
import { clockTime, duration, progress, remaining, span } from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import { type Tide, useTide } from "../../tide/use-tide"
import { pebbly } from "./fonts"
import { banks, current, depth, HOUR, LENGTH, restingPlace, stone, water } from "./stream"

import s from "./pebbles.module.css"

const VIEWS = [
  { id: "pile", label: "Pile", icon: IconStack2 },
  { id: "stream", label: "Stream", icon: IconRipple },
  { id: "jar", label: "Jar", icon: IconBottle },
  { id: "week", label: "Week", icon: IconStackBack },
] as const
type View = (typeof VIEWS)[number]["id"]

const theme = `${pebbly.variable} ${s["theme"]}`
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)

/** A spring that goes a little past its place and settles. */
const SPRING =
  "linear(0, 0.035 2.1%, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.077 20%, 1.12 24%, 1.13 27%, 1.1 32.8%, 1.04 39.6%, 0.99 46%, 0.98 53.8%, 0.998 69.8%, 1.003 80%, 1)"

/** One of four outlines, the same one every time for the same task. */
const formOf = (id: string) =>
  Array.from(id).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4

/** A task as a stone: its size is its length, its candy its kind, and its wet part its focus. */
function Pebble({
  id,
  category,
  minutes,
  share = 0,
  done = false,
  live = false,
  children,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly minutes: number
  readonly share?: number
  readonly done?: boolean
  readonly live?: boolean
  readonly children?: ReactNode
}) {
  const { width, height } = stone(minutes)
  return (
    <span
      className={s["pebble"]}
      data-kind={category}
      data-form={formOf(id)}
      data-live={live}
      style={{ width, height, "--share": `${Math.round(share * 100)}%` } as CSSProperties}
    >
      {children ??
        (done ? (
          <IconCheck size={22} stroke={2.5} aria-hidden="true" />
        ) : (
          <CategoryIcon category={category} size={minutes <= 15 ? 20 : 24} stroke={2} />
        ))}
    </span>
  )
}

/** Vision 5: a tray of pebbles, a stream for the day, a jar for the timer and last week's stacks. */
export function Pebbles() {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useState<View>("stream")
  const [from, setFrom] = useState<"left" | "right">("right")
  const [openId, setOpenId] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const bed = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLUListElement>(null)

  const go = (next: View) => {
    const order = VIEWS.map(({ id }) => id)
    setFrom(order.indexOf(next) > order.indexOf(view) ? "right" : "left")
    setView(next)
  }

  const placing = usePlacing(tide, {
    taken: "nearest",
    settle: { duration: 700, easing: SPRING },
    scroller,
    axis: "y",
    onBegin: () => {
      setOpenId(null)
      if (view !== "stream") go("stream")
    },
    locate: (x, y, task) => {
      const box = scroller.current?.getBoundingClientRect()
      const inner = bed.current?.getBoundingClientRect()
      if (box === undefined || inner === undefined) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return DAY_START + ((y - inner.top) / HOUR) * 60 - task.minutes / 2
    },
  })
  useListGlide(tray, tide.waiting.map(({ id }) => id).join(), { duration: 620, easing: SPRING })

  const showMinute = (minutes: number, behavior: ScrollBehavior) => {
    const box = scroller.current
    box?.scrollTo({ top: depth(minutes) - box.clientHeight * 0.32, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || (scroller.current?.clientHeight ?? 0) === 0) return
    opened.current = true
    showMinute(TODAY.clockStart / 60, "instant")
  }, [view])

  const preview = placing.placing
  const keysStart = preview?.mode === "keys" ? preview.start : null
  useEffect(() => {
    if (keysStart !== null) showMinute(keysStart, scrollBehavior())
  }, [keysStart])

  const { totals, timed, timer } = tide
  const places = tide.scheduled.map((task) => ({
    task,
    ...restingPlace(task.start ?? DAY_START, task.minutes),
  }))
  /** The bank with no label on it at this depth, for a mark of the hour or of now. */
  const freeBank = (minutes: number) =>
    places.some(({ y, label }) => label === "left" && Math.abs(y - depth(minutes)) < 34)
      ? ("right" as const)
      : ("left" as const)
  const bankStyle = (minutes: number, side: "left" | "right"): CSSProperties => ({
    top: depth(minutes),
    ...(side === "left"
      ? { right: `${100 - banks(minutes).left}%` }
      : { left: `${banks(minutes).right}%` }),
  })
  const nowBank = freeBank(tide.now)

  const bubble = (task: Task) => ({
    task,
    open: openId === task.id,
    onOpen: (open: boolean) => {
      setOpenId(open ? task.id : null)
      if (open) tide.select(task.id)
    },
    actions: taskActions(task, {
      tide,
      placing,
      edit: editor.edit,
      words: { place: "Set down", unschedule: "To the pile" },
    }),
  })
  const hold = (task: Task) => (event: ReactPointerEvent<Element>) =>
    placing.hold(task, true)(event)

  return (
    <div className={`${theme} ${s["page"]}`} data-view={view} data-from={from}>
      <header className={s["head"]}>
        <h1 className={s["date"]}>
          {TODAY.weekday}
          <span>
            {" "}
            {TODAY.day} {TODAY.month}
          </span>
        </h1>
        <p className={s["totals"]}>
          <span>
            <b>{duration(totals.focused)}</b> focused of {duration(totals.planned)}
          </span>
          <span>
            <b>
              {totals.done} of {totals.tasks}
            </b>{" "}
            done
          </span>
        </p>
        <Link href="/" prefetch={false} className={s["brand"]}>
          Tide
        </Link>
        <button type="button" className={s["primary"]} onClick={editor.create}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" />
          New task
        </button>
      </header>

      <main className={s["shore"]}>
        <section
          className={s["pile"]}
          aria-labelledby="v5-pile"
          data-shelf=""
          data-over={preview?.toShelf === true}
        >
          <h2 id="v5-pile">Pile</h2>
          <ul ref={tray} className={s["stones"]}>
            {tide.waiting.map((task) => (
              <li key={task.id} data-flip={task.id} data-lifted={preview?.task.id === task.id}>
                <Bubble {...bubble(task)}>
                  <Popover.Trigger
                    data-task={task.id}
                    className={s["stone"]}
                    onPointerDown={hold(task)}
                  >
                    <Pebble
                      id={task.id}
                      category={task.category}
                      minutes={task.minutes}
                      done={task.done}
                    />
                    <span className={s["stoneText"]} data-done={task.done}>
                      <span>{task.title}</span>
                      <Hidden>, {categoryName(task.category)}, </Hidden>
                      <small>{duration(task.minutes)}</small>
                      {task.done ? <Hidden>, done</Hidden> : null}
                    </span>
                  </Popover.Trigger>
                </Bubble>
              </li>
            ))}
          </ul>
          {tide.waiting.length === 0 ? (
            <p className={s["note"]}>Every pebble is in the stream. Drag one back here to wait.</p>
          ) : null}
        </section>

        <section className={s["stream"]} aria-labelledby="v5-stream">
          <div className={s["panelHead"]}>
            <h2 id="v5-stream">Stream</h2>
            <button
              type="button"
              className={s["button"]}
              onClick={() => showMinute(tide.now, scrollBehavior())}
            >
              <IconCurrentLocation size={20} stroke={2} aria-hidden="true" />
              Now
            </button>
          </div>
          <section
            className={s["scroller"]}
            ref={scroller}
            // A region that scrolls has to be reachable with the keyboard.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            aria-label="The day, 06:00 to 24:00"
          >
            <div className={s["bed"]} ref={bed} style={{ height: LENGTH }}>
              <svg
                viewBox={`0 0 100 ${LENGTH}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                className={s["water"]}
              >
                <path d={water()} className={s["flow"]} />
                <path d={current(-9)} className={s["current"]} />
                <path d={current(3)} className={s["current"]} data-late="" />
                <path d={current(11)} className={s["current"]} />
              </svg>
              <div aria-hidden="true">
                {HOURS.map((hour) => {
                  const side = freeBank(hour * 60)
                  return (
                    <span
                      key={hour}
                      className={s["hour"]}
                      data-side={side}
                      data-near={Math.abs(hour * 60 - tide.now) < 15 && side === nowBank}
                      style={bankStyle(hour * 60, side)}
                    >
                      {clockTime(hour * 60)}
                    </span>
                  )
                })}
              </div>
              <span
                className={s["nowLine"]}
                aria-hidden="true"
                style={{
                  top: depth(tide.now),
                  left: `${banks(tide.now).left}%`,
                  right: `${100 - banks(tide.now).right}%`,
                }}
              />
              <span className={s["now"]} data-side={nowBank} style={bankStyle(tide.now, nowBank)}>
                <Hidden>Now </Hidden>
                {clockTime(tide.now)}
              </span>
              <ol className={s["resting"]}>
                {places.map(({ task, x, y, label }) => (
                  <li
                    key={task.id}
                    data-label={label}
                    data-lifted={preview?.task.id === task.id}
                    style={
                      {
                        left: `${x}%`,
                        top: y,
                        "--half": `${stone(task.minutes).width / 2}px`,
                        "--room": label === "right" ? `${100 - x}` : `${x}`,
                      } as CSSProperties
                    }
                  >
                    <Bubble {...bubble(task)}>
                      <Popover.Trigger
                        data-task={task.id}
                        className={s["rest"]}
                        onPointerDown={hold(task)}
                      >
                        <span data-block={task.id} className={s["settle"]}>
                          <Pebble
                            id={task.id}
                            category={task.category}
                            minutes={task.minutes}
                            share={progress(task)}
                            done={task.done}
                            live={timer?.taskId === task.id}
                          />
                        </span>
                        <span className={s["label"]} data-done={task.done}>
                          <span>{task.title}</span>
                          <small aria-hidden="true">
                            {clockTime(task.start ?? 0)}–
                            {clockTime((task.start ?? 0) + task.minutes)}
                          </small>
                          <Hidden>, {describeTask(task)}</Hidden>
                        </span>
                      </Popover.Trigger>
                    </Bubble>
                  </li>
                ))}
              </ol>
              {preview !== null && preview.start !== null ? (
                <Shadow task={preview.task} start={preview.start} />
              ) : null}
            </div>
          </section>
          <PlacingBar
            api={placing}
            place="Set down"
            classes={{
              bar: s["placing"],
              text: s["placingText"],
              button: s["button"],
              primary: s["primary"],
            }}
          />
        </section>

        <section className={s["jarPanel"]} aria-labelledby="v5-jar">
          <div className={s["panelHead"]}>
            <h2 id="v5-jar">Jar</h2>
            <SpeedToggle tide={tide} className={s["speed"]} />
          </div>
          {timed === undefined ? (
            <>
              <Jar tide={tide} task={undefined} />
              <p className={s["note"]}>The jar is empty. Choose a pebble and start its focus.</p>
            </>
          ) : (
            <>
              <h3 className={s["jarTitle"]}>{timed.title}</h3>
              <p className={s["jarTime"]}>
                {timed.start === null ? "In the pile" : span(timed.start, timed.minutes)}
              </p>
              <Jar tide={tide} task={timed} />
              <Digits seconds={remaining(timed)} className={s["numerals"]} />
              <output className={s["jarTime"]}>
                {tide.finished?.id === timed.id
                  ? "The jar is full"
                  : `left of ${duration(timed.minutes)}`}
              </output>
              <div className={s["controls"]}>
                <TimerControls
                  tide={tide}
                  task={timed}
                  classes={{ primary: s["primary"], stop: s["button"] }}
                />
              </div>
            </>
          )}
        </section>

        <LastWeek />
      </main>

      <div className={s["dock"]}>
        <MiniTimer
          tide={tide}
          onOpen={() => go("jar")}
          classes={{
            strip: s["mini"],
            open: s["miniOpen"],
            primary: s["primary"],
            stop: s["button"],
          }}
        />
        <ToggleGroup
          aria-label="Part of the planner"
          className={s["bar"]}
          value={[view]}
          onValueChange={([next]) => {
            if (next !== undefined) go(next)
          }}
        >
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <Toggle key={id} value={id} className={s["barItem"]}>
              <Icon size={22} stroke={2} aria-hidden="true" />
              {label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <DragGhost api={placing} className={s["ghost"]} fit={false}>
        {preview === null ? null : (
          <Pebble
            id={preview.task.id}
            category={preview.task.category}
            minutes={preview.task.minutes}
            share={progress(preview.task)}
            done={preview.task.done}
          />
        )}
      </DragGhost>
      <TaskEditor
        tide={tide}
        editor={editor}
        classes={{ ...s, theme }}
        mark={(category) => (
          <span className={s["dot"]} data-kind={category}>
            <CategoryIcon category={category} size={18} stroke={2} />
          </span>
        )}
        preview={({ category, minutes, title }) => (
          <div className={s["sample"]} aria-hidden="true">
            <Pebble id={title === "" ? "a" : "ab"} category={category} minutes={minutes} />
          </div>
        )}
      />
      <Toasts
        classes={{ viewport: `${theme} ${s["toasts"]}`, toast: s["toast"], undo: s["undo"] }}
      />
    </div>
  )
}

/** Where a pebble would come to rest, as a dashed outline with its time. */
function Shadow({ task, start }: { readonly task: Task; readonly start: number }) {
  const { x, y } = restingPlace(start, task.minutes)
  const { width, height } = stone(task.minutes)
  return (
    <span
      className={s["shadow"]}
      data-form={formOf(task.id)}
      aria-hidden="true"
      style={{ left: `${x}%`, top: y, width, height }}
    >
      <span>{clockTime(start)}</span>
    </span>
  )
}

/** The bubble a pebble opens, with what can be done with it. */
function Bubble({
  task,
  open,
  onOpen,
  actions,
  children,
}: {
  readonly task: Task
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
  readonly actions: ReadonlyArray<TaskAction>
  readonly children: ReactNode
}) {
  // An action that moves the keyboard on (to the placing bar or the editor) must keep it there.
  const comeBack = useRef(true)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        comeBack.current = true
        onOpen(next)
      }}
    >
      {children}
      <Popover.Portal className={theme}>
        <Popover.Positioner sideOffset={8} collisionPadding={10} className={s["bubbleLayer"]}>
          <Popover.Popup
            className={s["bubble"]}
            finalFocus={() => (comeBack.current ? undefined : false)}
          >
            <Popover.Title className={s["bubbleTitle"]}>{task.title}</Popover.Title>
            <Popover.Description className={s["bubbleText"]}>
              {describeTask(task)}
            </Popover.Description>
            <div className={s["bubbleActions"]}>
              {actions.map(({ id, label, icon: Icon, run }) => (
                <button
                  key={id}
                  type="button"
                  data-main={id === "start"}
                  onClick={() => {
                    comeBack.current = id === "done" || id === "start"
                    onOpen(false)
                    run()
                  }}
                >
                  <Icon size={22} stroke={2} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** The bottom of the jar and the line it fills to, in the units of its drawing. */
const FLOOR = 292
const BRIM = 78
const GLASS =
  "M44 52 H156 Q178 60 178 88 V264 Q178 294 148 294 H52 Q22 294 22 264 V88 Q22 60 44 52Z"
const WAVE = "M-100 0 Q-75 -6 -50 0 T0 0 T50 0 T100 0 T150 0 T200 0 T250 0 T300 0 V300 H-100Z"

/** The jar: a pebble for each quarter of an hour, and water that rises around them. */
function Jar({ tide, task }: { readonly tide: Tide; readonly task: Task | undefined }) {
  const share = task === undefined ? 0 : progress(task)
  const quarters = task === undefined ? 0 : task.minutes / 15
  const active = task !== undefined && tide.timer?.taskId === task.id
  const filled = active || share > 0
  const stones = Array.from({ length: quarters }, (_, index) => {
    const row = Math.floor(index / 4)
    return {
      x: 47 + (index % 4) * 34 + (row % 2 === 0 ? 0 : 5),
      y: FLOOR - 13 - row * 25,
    }
  })
  const level = { transform: `translateY(${FLOOR + 6 - share * (FLOOR + 6 - BRIM)}px)` }
  return (
    <svg
      viewBox="0 0 200 310"
      className={s["jar"]}
      data-running={active && tide.running}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="v5-inside">
          <path d={GLASS} />
        </clipPath>
      </defs>
      <path className={s["glass"]} d={GLASS} />
      <g clipPath="url(#v5-inside)">
        <g className={s["level"]} style={level}>
          <path className={s["slosh"]} data-behind="" d={WAVE} />
        </g>
        <g key={`${task?.id}-${filled}`} data-kind={task?.category}>
          {stones.map(({ x, y }, index) => (
            <g key={y * 1000 + x} transform={`translate(${x} ${y})`}>
              <ellipse
                rx={16.5}
                ry={12}
                transform={`rotate(${((index * 7) % 5) * 5 - 10})`}
                className={filled ? s["jarStone"] : s["jarGap"]}
                style={{ "--index": index } as CSSProperties}
              />
            </g>
          ))}
        </g>
        <g className={s["level"]} style={level}>
          <path className={s["slosh"]} d={WAVE} />
        </g>
      </g>
      <path className={s["brim"]} d={`M24 ${BRIM} H176`} />
      {stones.slice(1).map((_, index) => {
        const y = FLOOR + 6 - ((index + 1) / quarters) * (FLOOR + 6 - BRIM)
        return <path key={y} className={s["mark"]} d={`M166 ${y.toFixed(1)} H176`} />
      })}
      <path className={s["shine"]} d="M36 98 V236" />
      <rect className={s["lid"]} x="36" y="30" width="128" height="22" rx="9" />
    </svg>
  )
}

const hoursOf = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

/** Last week: a stack for each day, and the chosen day's figures and pebbles beneath. */
function LastWeek() {
  const [chosen, setChosen] = useState(BEST_DAY.id)
  const day = WEEK.find(({ id }) => id === chosen) ?? BEST_DAY
  return (
    <section className={s["week"]} aria-labelledby="v5-week">
      <div className={s["panelHead"]}>
        <h2 id="v5-week">Last week</h2>
      </div>
      <p className={s["weekSum"]}>
        <b>{duration(WEEK_TOTALS.focused)}</b> focused of {duration(WEEK_TOTALS.planned)} planned,{" "}
        <b>{WEEK_TOTALS.done}</b> of {WEEK_TOTALS.tasks} tasks done
      </p>
      <ul className={s["stacks"]}>
        {WEEK.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className={s["stack"]}
              aria-pressed={entry.id === day.id}
              onClick={() => setChosen(entry.id)}
            >
              <span className={s["column"]} aria-hidden="true">
                {entry.tasks
                  .toSorted((a, b) => Number(b.done) - Number(a.done))
                  .map((task, index) => (
                    <span
                      key={task.id}
                      data-kind={task.category}
                      data-done={task.done}
                      data-form={index % 4}
                      style={
                        {
                          "--index": index,
                          "--size": `${62 + Math.min(120, task.planned) * 0.31}%`,
                        } as CSSProperties
                      }
                    />
                  ))}
              </span>
              <span className={s["stackDay"]}>{entry.short}</span>
              <span className={s["stackTime"]}>
                {hoursOf(entry.focused)}
                <Hidden>
                  {" "}
                  hours focused, {entry.done} of {entry.tasks.length} tasks done
                </Hidden>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className={s["key"]} aria-hidden="true">
        <span data-done="true">Finished</span>
        <span data-done="false">Planned only</span>
      </p>
      <div className={s["dayCard"]} key={day.id}>
        <h3>
          {day.weekday} {day.day}
        </h3>
        <p>
          {duration(day.focused)} focused of {duration(day.planned)} planned
        </p>
        <ul>
          {day.tasks.map((task) => (
            <li key={task.id} data-done={task.done}>
              <span className={s["dot"]} data-kind={task.category}>
                <CategoryIcon category={task.category} size={16} stroke={2} />
              </span>
              <span>
                {task.title}
                <Hidden>
                  , {categoryName(task.category)}, {task.done ? "finished" : "not finished"},{" "}
                </Hidden>
              </span>
              <span>{duration(task.focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
