"use client"

import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowsDown,
  IconBottle,
  IconCheck,
  IconGrain,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconStack3,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import {
  type CategoryId,
  CATEGORY_NAME,
  DAY_LENGTH,
  DAY_START,
  HOURS,
  type Task,
  TODAY,
} from "../../tide/data"
import {
  CATEGORY_ICON,
  FastForward,
  Hidden,
  IconButton,
  NoticeLine,
  PlacingBar,
  Scroll,
  TaskMenu,
  useHashView,
  useTaskMenu,
  useTimerControls,
} from "../../tide/parts"
import { type DaySummary, type Planner, usePlanner, weekTotals } from "../../tide/planner"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import {
  amount,
  clock,
  countdown,
  hoursMinutes,
  progress,
  remaining,
  span,
  spokenSpan,
} from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import {
  bank,
  bend,
  downstream,
  fullLevel,
  GRAIN,
  JAR,
  layGrains,
  pebbleSize,
  reach,
  rounding,
  STREAM_HEIGHT,
  WATER,
} from "./shapes"

import styles from "./pebbles.module.css"

const WORDS = { schedule: "Put in the stream", back: "Back to the pile" }

const VIEWS = ["stream", "pile", "jar", "week"] as const

const TABS = [
  { view: "pile", label: "Pile", Icon: IconGrain },
  { view: "stream", label: "Stream", Icon: IconRipple },
  { view: "jar", label: "Jar", Icon: IconBottle },
  { view: "week", label: "Week", Icon: IconStack3 },
] as const

function Pebble({
  id,
  category,
  minutes,
  small = false,
  done = false,
  hollow = false,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly minutes: number
  /** Too small for an icon, as in the stacks of the week. */
  readonly small?: boolean
  readonly done?: boolean
  /** Only the outline of what was planned. */
  readonly hollow?: boolean
}) {
  const { width, height } = pebbleSize(minutes)
  const Icon = done ? IconCheck : CATEGORY_ICON[category]
  const size = Math.max(12, Math.min(28, height * 0.5))
  return (
    <span
      className={styles.pebble}
      data-category={category}
      data-hollow={hollow}
      style={{ "--width": width, "--height": height, borderRadius: rounding(id) } as CSSProperties}
      aria-hidden="true"
    >
      {small ? null : <Icon size={size} stroke={2.25} />}
    </span>
  )
}

/** A readout whose digits keep their places, since the numerals of this face differ in width. */
const Digits = ({ text }: { readonly text: string }) => (
  <span className={styles.digits} aria-hidden="true">
    {Array.from(text).map((digit, index) => (
      // The place is what a digit is known by here.
      <span key={`${text.length}-${index - text.length}`} data-colon={digit === ":"}>
        {digit}
      </span>
    ))}
  </span>
)

const SPRING =
  "linear(0, 0.31 7%, 0.86 17%, 1.07 25%, 1.12 31%, 1.05 42%, 0.985 54%, 0.99 64%, 1.003 78%, 1)"

/** When a pebble leaves the pile the others roll to their new places. */
const useRolling = (list: RefObject<HTMLUListElement | null>, order: string) => {
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const next = new Map<string, number>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("li[data-id]") ?? []) {
      const id = item.dataset["id"] ?? ""
      const before = places.current.get(id)
      next.set(id, item.offsetTop)
      if (!still && before !== undefined && before !== item.offsetTop)
        item.animate([{ translate: `0 ${before - item.offsetTop}px` }, { translate: "0 0" }], {
          duration: 700,
          easing: SPRING,
        })
    }
    places.current = next
  }, [list, order])
}

function Jar({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, dispatch } = planner
  const { main, active, running, label, Icon, toggle, stop } = useTimerControls(planner)
  if (task === undefined)
    return (
      <div className={styles.jarBody}>
        <p className={styles.card}>The jar is empty. Add a pebble to fill it.</p>
      </div>
    )
  const grains = layGrains(task.duration)
  const settled = Math.floor(task.focused / 60 / GRAIN)
  const level = progress(task) * fullLevel(grains)
  const minutes = Math.floor(task.focused / 60)
  const spent = remaining(task) === 0 && !task.done
  const left = countdown(remaining(task))
  return (
    <div className={styles.jarBody}>
      <svg className={styles.jar} viewBox="0 0 220 288" aria-hidden="true">
        <defs>
          <clipPath id="pebbles-jar">
            <path d="M46 40H174V56C174 66 202 72 202 96V248C202 264 192 274 176 274H44C28 274 18 264 18 248V96C18 72 46 66 46 56Z" />
          </clipPath>
        </defs>
        <path
          className={styles.glass}
          d="M46 40H174V56C174 66 202 72 202 96V248C202 264 192 274 176 274H44C28 274 18 264 18 248V96C18 72 46 66 46 56Z"
        />
        <g clipPath="url(#pebbles-jar)" key={task.id}>
          {grains.map((grain, index) => (
            <g
              key={`${index < settled ? "in" : "out"}-${grain.x}-${grain.y}`}
              transform={`translate(${grain.x} ${grain.y}) rotate(${grain.tilt})`}
            >
              <ellipse
                className={index < settled ? styles.grain : styles.missing}
                data-category={task.category}
                rx={grain.width / 2}
                ry={grain.height / 2}
              />
            </g>
          ))}
          <g
            className={styles.jarWater}
            data-running={running}
            style={{ transform: `translateY(${JAR.floor + 6 - level}px)` }}
          >
            <path
              className={styles.slosh}
              d="M-60 0Q-37 -7 -15 0T30 0T75 0T120 0T165 0T210 0T255 0T300 0V300H-60Z"
            />
          </g>
        </g>
        <path className={styles.shine} d="M34 104V214" />
        <rect className={styles.lid} x="38" y="14" width="144" height="28" rx="12" />
      </svg>
      <div className={styles.card}>
        <h3 className={styles.jarTitle}>{task.title}</h3>
        <p className={styles.timer} data-long={left.length > 5}>
          <Digits text={left} />
          <Hidden>{left} left</Hidden>
        </p>
        <Progress.Root
          className={styles.under}
          value={minutes}
          max={task.duration}
          getAriaValueText={() => `${minutes} of ${task.duration} minutes focused`}
          aria-label={`Focus on ${task.title}`}
        >
          {minutes} of {task.duration} min in the jar
        </Progress.Root>
        <div className={styles.controls}>
          <Button
            ref={main}
            className={styles.primary}
            disabled={task.done}
            onClick={spent ? () => dispatch({ type: "toggleDone", id: task.id }) : toggle}
          >
            {spent || task.done ? (
              <IconCheck size={20} stroke={2.5} aria-hidden="true" />
            ) : (
              <Icon size={20} stroke={2.5} aria-hidden="true" />
            )}
            {task.done ? "Done" : spent ? "Mark done" : label}
          </Button>
          {active ? (
            <>
              <IconButton
                className={styles.round}
                theme={styles.theme}
                label="Stop the timer"
                onClick={stop}
              >
                <IconPlayerStop size={20} stroke={2.5} aria-hidden="true" />
              </IconButton>
              <FastForward planner={planner} className={styles.round} theme={styles.theme} />
            </>
          ) : null}
          {spent ? (
            <Button
              className={styles.secondary}
              onClick={() => dispatch({ type: "extend", id: task.id })}
            >
              <IconPlus size={20} stroke={2.5} aria-hidden="true" /> 15 min
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** A day of the week as a stack: a pebble for each task done, an outline for each left over. */
const Stack = ({ day }: { readonly day: DaySummary }) => (
  <Toggle className={styles.stack} value={day.id}>
    <span className={styles.tower}>
      {day.tasks
        .toSorted((one, other) => Number(one.done) - Number(other.done))
        .map((task, index) => (
          <span
            key={task.id}
            className={styles.layer}
            style={{ "--order": day.tasks.length - index } as CSSProperties}
          >
            <Pebble
              id={task.id}
              category={task.category}
              minutes={task.duration}
              small
              hollow={!task.done}
            />
          </span>
        ))}
    </span>
    <span className={styles.stackName}>{day.short}</span>
    <span className={styles.stackTime}>
      {hoursMinutes(day.focused)}
      <Hidden>
        {" "}
        focused, {day.done} of {day.total} done
      </Hidden>
    </span>
  </Toggle>
)

function Week({ planner }: { readonly planner: Planner }) {
  const { week } = planner
  const [chosen, setChosen] = useState("sat")
  const totals = weekTotals(week)
  const day = week.find(({ id }) => id === chosen)
  return (
    <div className={styles.weekBody}>
      <div>
        <ToggleGroup
          className={styles.stacks}
          aria-label="Days of the week"
          value={[chosen]}
          onValueChange={([next]) => {
            if (next !== undefined) setChosen(next)
          }}
        >
          {week.map((entry) => (
            <Stack key={entry.id} day={entry} />
          ))}
        </ToggleGroup>
        <p className={styles.weekSum}>
          {amount(totals.focused)} focused of {amount(totals.planned)} planned, {totals.done} of{" "}
          {totals.total} tasks done.
        </p>
      </div>
      {day === undefined ? null : (
        <section key={day.id} className={styles.card} aria-labelledby="pebbles-day">
          <h3 id="pebbles-day" className={styles.dayTitle}>
            {day.name} {day.date}
          </h3>
          <p className={styles.under}>
            {amount(day.focused)} of {amount(day.planned)}, {day.done} of {day.total} done
          </p>
          <ul className={styles.dayTasks}>
            {day.tasks.map((task) => (
              <li key={task.id}>
                <span className={styles.dot} data-category={task.category} data-done={task.done}>
                  {task.done ? <IconCheck size={14} stroke={3} aria-hidden="true" /> : null}
                </span>
                <span>
                  {task.title}
                  <Hidden>{task.done ? ", done" : ", not done"}</Hidden>
                </span>
                <span className={styles.figure}>{amount(Math.round(task.focused / 60))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** Where a pebble of this length rests in the stream, and on which side its name has room. */
const rest = (start: number, duration: number) => {
  const top = downstream(start)
  const { width } = pebbleSize(duration)
  const middle = bend(top + downstream(DAY_START + duration) / 2)
  const side = middle > 50 ? "left" : "right"
  return {
    side,
    style: {
      top,
      height: downstream(DAY_START + duration),
      maxWidth: `calc(${side === "left" ? middle : 100 - middle}% + ${width / 2 - 4}px)`,
      [side === "left" ? "right" : "left"]:
        side === "left"
          ? `calc(${100 - middle}% - ${width / 2}px)`
          : `calc(${middle}% - ${width / 2}px)`,
    } satisfies CSSProperties,
  } as const
}

/** Vision 5, Pebbles and jar: the pile, the stream, the jar and the week, side by side. */
export function Pebbles() {
  const planner = usePlanner()
  const { dispatch, placing, placingTask, running, session, minute, waiting } = planner
  const { scheduled, focusTask } = planner
  const dialog = useTaskDialog()
  const menu = useTaskMenu()
  const [view, show] = useHashView(VIEWS, "stream")
  const stream = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const { grab, ghost, lifted, overTray } = usePlacing({
    planner,
    surface: stream,
    scroller,
    tray: pile,
    anchor: "middle",
    minuteAt: ({ y }, box) => DAY_START + ((y - box.top) / box.height) * DAY_LENGTH,
  })
  useRolling(list, waiting.map(({ id }) => id).join())

  const goToNow = (behavior?: ScrollBehavior) => {
    const hour = Math.floor(minute / 60) - 1
    const top = downstream(hour * 60) - 16
    scroller.current?.scrollTo(behavior === undefined ? { top } : { top, behavior })
  }
  const open = useRef(goToNow)
  useEffect(() => open.current("instant"), [])

  // On a phone the stream is a view of its own: a pebble on its way there brings it up.
  const placingId = placing?.taskId
  useEffect(() => {
    if (placingId !== undefined) show("stream")
  }, [placingId, show])

  const press = (task: Task) => (event: React.MouseEvent<HTMLElement>) => {
    dispatch({ type: "select", id: task.id })
    menu.openFrom(task.id)(event)
  }
  const lift = planner.tasks.find(({ id }) => id === lifted)
  const index = TABS.findIndex((tab) => tab.view === view)
  const nowTop = downstream(minute)
  const spot =
    placing === null || placing.start === null || placingTask === undefined
      ? null
      : { ...rest(placing.start, placingTask.duration), start: placing.start, task: placingTask }

  return (
    <div className={`${styles.theme} ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.today}>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <NoticeLine planner={planner} className={styles.notice} />
        <Button className={styles.secondary} onClick={dialog.add}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" />
          <span>
            Add<span className={styles.roomy}> task</span>
          </span>
        </Button>
      </header>

      <main className={styles.main}>
        <div className={styles.views} style={{ "--view": index } as CSSProperties}>
          <section
            ref={pile}
            className={styles.pile}
            data-on={view === "pile"}
            data-over={overTray}
            aria-labelledby="pebbles-pile"
          >
            <h2 id="pebbles-pile" className={styles.heading}>
              Pile
            </h2>
            <Scroll theme={styles.theme}>
              {waiting.length === 0 ? (
                <p className={styles.card}>All pebbles are in the stream.</p>
              ) : (
                <ul ref={list} className={styles.heap}>
                  {waiting.map((task) => (
                    <li key={task.id} data-id={task.id}>
                      <Button
                        className={styles.stone}
                        data-task={task.id}
                        data-done={task.done}
                        data-lifted={placing?.taskId === task.id}
                        aria-haspopup="menu"
                        onPointerDown={grab(task.id)}
                        onContextMenu={menu.openAt(task.id)}
                        onClick={press(task)}
                      >
                        <span className={styles.seat}>
                          <Pebble
                            id={task.id}
                            category={task.category}
                            minutes={task.duration}
                            done={task.done}
                          />
                        </span>
                        <span className={styles.name}>
                          {task.title}
                          <Hidden>
                            {`, ${CATEGORY_NAME[task.category]}${task.done ? ", done" : ""},`}
                          </Hidden>
                          <span>{amount(task.duration)}</span>
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Scroll>
          </section>

          <section
            className={styles.stream}
            data-on={view === "stream"}
            aria-labelledby="pebbles-stream"
          >
            <div className={styles.headRow}>
              <h2 id="pebbles-stream" className={styles.heading}>
                Stream
              </h2>
              <Button className={styles.small} onClick={() => goToNow()}>
                <IconArrowsDown size={18} stroke={2.25} aria-hidden="true" /> Now
              </Button>
            </div>
            <div ref={scroller} className={styles.scroller}>
              <div
                ref={stream}
                className={styles.course}
                style={{ height: STREAM_HEIGHT }}
                data-loose={placing?.held === false}
              >
                <svg
                  className={styles.water}
                  viewBox={`0 0 100 ${STREAM_HEIGHT}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path className={styles.flow} d={WATER} />
                  <path className={styles.ripple} d={bank(-1, 6)} />
                  <path className={styles.ripple} data-late="" d={bank(1, 7)} />
                  <path className={styles.edge} d={bank(-1)} />
                  <path className={styles.edge} d={bank(1)} />
                </svg>
                <ul className={styles.hours} aria-hidden="true">
                  {HOURS.map((hour) => {
                    const top = downstream(hour * 60)
                    const right = bend(top) > 50
                    return (
                      <li
                        key={hour}
                        data-covered={Math.abs(minute - hour * 60) < 12}
                        style={{
                          top,
                          [right ? "left" : "right"]:
                            `calc(${right ? bend(top) + reach(top) : 100 - bend(top) + reach(top)}% + 10px)`,
                        }}
                      >
                        {clock(hour * 60)}
                      </li>
                    )
                  })}
                </ul>
                <div
                  className={styles.now}
                  data-running={running}
                  style={
                    {
                      top: nowTop,
                      "--left": `${bend(nowTop) - reach(nowTop)}%`,
                      "--right": `${100 - bend(nowTop) - reach(nowTop)}%`,
                    } as CSSProperties
                  }
                  data-side={bend(nowTop) > 50 ? "right" : "left"}
                >
                  <span>
                    <Hidden>Now </Hidden>
                    {clock(minute)}
                  </span>
                </div>
                <ul className={styles.bed}>
                  {scheduled.map((task) => {
                    const start = task.start ?? 0
                    const { side, style } = rest(start, task.duration)
                    return (
                      <li
                        key={`${task.id}-${start}`}
                        className={styles.place}
                        data-side={side}
                        style={style}
                      >
                        <Button
                          className={styles.stone}
                          data-task={task.id}
                          data-done={task.done}
                          data-short={task.duration < 30}
                          data-active={session?.taskId === task.id}
                          data-lifted={placing?.taskId === task.id}
                          aria-haspopup="menu"
                          onPointerDown={grab(task.id)}
                          onContextMenu={menu.openAt(task.id)}
                          onClick={press(task)}
                        >
                          <Pebble
                            id={task.id}
                            category={task.category}
                            minutes={task.duration}
                            done={task.done}
                          />
                          <span className={styles.name}>
                            {task.title}
                            <Hidden>
                              {`, ${CATEGORY_NAME[task.category]}, ${spokenSpan(start, task.duration)}${task.done ? ", done" : ""}`}
                            </Hidden>
                            <span aria-hidden="true">
                              {session?.taskId === task.id
                                ? `${Math.ceil(remaining(task) / 60)} min left`
                                : span(start, task.duration)}
                            </span>
                          </span>
                        </Button>
                      </li>
                    )
                  })}
                </ul>
                {spot === null ? null : (
                  <div
                    className={styles.spot}
                    data-side={spot.side}
                    data-short={spot.task.duration < 30}
                    style={spot.style}
                    data-preview=""
                    aria-hidden="true"
                  >
                    <Pebble
                      id={spot.task.id}
                      category={spot.task.category}
                      minutes={spot.task.duration}
                      hollow
                    />
                    <span className={styles.name}>{span(spot.start, spot.task.duration)}</span>
                  </div>
                )}
              </div>
            </div>
            {placing !== null && !placing.held ? (
              <PlacingBar planner={planner} className={styles.placing} />
            ) : null}
          </section>

          <section
            className={styles.jarPanel}
            data-on={view === "jar"}
            aria-labelledby="pebbles-jar-title"
          >
            <h2 id="pebbles-jar-title" className={styles.heading}>
              Jar
            </h2>
            <Jar planner={planner} />
          </section>

          <section className={styles.week} data-on={view === "week"} aria-labelledby="pebbles-week">
            <h2 id="pebbles-week" className={styles.heading}>
              Week <span>{TODAY.weekSpan}</span>
            </h2>
            <Scroll theme={styles.theme}>
              <Week planner={planner} />
            </Scroll>
          </section>
        </div>
      </main>

      <footer className={styles.footer}>
        {session !== null && focusTask !== undefined && view !== "jar" ? (
          <div className={styles.mini}>
            <Digits text={countdown(remaining(focusTask))} />
            <span className={styles.miniTitle}>{focusTask.title}</span>
            <Button
              className={styles.small}
              onClick={() => dispatch({ type: running ? "pause" : "resume" })}
            >
              {running ? "Pause" : "Resume"}
            </Button>
          </div>
        ) : null}
        <nav aria-label="Views">
          <ToggleGroup
            className={styles.tabs}
            value={[view]}
            onValueChange={([next]) => {
              const found = VIEWS.find((name) => name === next)
              if (found !== undefined) show(found)
            }}
          >
            {TABS.map(({ view: name, label, Icon }) => (
              <Toggle key={name} className={styles.tab} value={name}>
                <Icon size={22} stroke={2} aria-hidden="true" />
                {label}
              </Toggle>
            ))}
          </ToggleGroup>
        </nav>
      </footer>

      {lift === undefined ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <Pebble id={lift.id} category={lift.category} minutes={lift.duration} />
        </div>
      )}
      <TaskMenu
        planner={planner}
        menu={menu}
        words={WORDS}
        onEdit={dialog.edit}
        theme={styles.theme}
      />
      <TaskDialog
        planner={planner}
        dialog={dialog}
        theme={styles.theme}
        kindMark={(category) => {
          const Icon = CATEGORY_ICON[category]
          return (
            <span className={styles.dot} data-category={category} data-done="true">
              <Icon size={15} stroke={2.25} aria-hidden="true" />
            </span>
          )
        }}
        lengthMark={(minutes) => (
          <span
            className={styles.measure}
            style={{ width: 6 + minutes / 12, height: 5 + minutes / 12 }}
          />
        )}
      />
    </div>
  )
}
