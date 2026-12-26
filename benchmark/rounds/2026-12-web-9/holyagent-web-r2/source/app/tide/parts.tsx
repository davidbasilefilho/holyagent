"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Slider } from "@base-ui/react/slider"
import { Toast } from "@base-ui/react/toast"
import { Toggle } from "@base-ui/react/toggle"
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { flushSync } from "react-dom"

import { DAY_END, DAY_START, STEP, type Task } from "./data"
import { FAST } from "./planner"
import { range } from "./time"
import { reducedMotion, type Tide } from "./use-tide"

// Pieces with behaviour every vision needs and no look of their own: each vision passes the
// classes, so the same control can be a hairline button in one and a glass pebble in another.

export interface ToastClasses {
  readonly viewport: string | undefined
  readonly toast: string | undefined
}

function Toasts({ classes }: { readonly classes: ToastClasses }) {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={classes.toast} swipeDirection="right">
      <Toast.Content>
        <Toast.Title />
        <Toast.Description />
      </Toast.Content>
      {toast.actionProps === undefined ? null : <Toast.Action />}
    </Toast.Root>
  ))
}

/** Gives a vision its toasts. `theme` carries the vision's fonts and colours into the portal. */
export function TideProvider({
  theme,
  classes,
  children,
}: {
  readonly theme: string
  readonly classes: ToastClasses
  readonly children: ReactNode
}) {
  return (
    <Toast.Provider timeout={6000} limit={1}>
      {children}
      <Toast.Portal className={theme}>
        <Toast.Viewport className={classes.viewport}>
          <Toasts classes={classes} />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

/** Speaks what changed to a screen reader. */
export function Announcer({ tide }: { readonly tide: Tide }) {
  return (
    <p className="sr-only" aria-live="polite">
      {tide.message}
    </p>
  )
}

/** The task under the pointer while it is dragged; `use-tide` moves it. */
export function Ghost({
  tide,
  className,
  children,
}: {
  readonly tide: Tide
  readonly className: string | undefined
  readonly children: (task: Task) => ReactNode
}) {
  const { dragging, placingTask } = tide
  if (!dragging || placingTask === undefined) return null
  return (
    <GhostBody tide={tide} className={className}>
      {children(placingTask)}
    </GhostBody>
  )
}

function GhostBody({
  tide: { ghost, press },
  className,
  children,
}: {
  readonly tide: Tide
  readonly className: string | undefined
  readonly children: ReactNode
}) {
  // Only the first frame: from then on the drag writes the transform itself.
  const [from] = useState(press)
  return (
    <div
      ref={ghost}
      className="tide-ghost"
      style={{ transform: `translate3d(${from?.x ?? 0}px, ${from?.y ?? 0}px, 0)` }}
      aria-hidden="true"
    >
      <div className={className}>{children}</div>
    </div>
  )
}

export interface PlaceBarClasses {
  readonly bar: string | undefined
  readonly time: string | undefined
  readonly slider: string | undefined
  readonly button: string | undefined
  readonly primary: string | undefined
}

/**
 * The alternative to dragging: a bar that moves the task being placed along the day with the arrow
 * keys, a slider or its buttons. It appears over the page, so nothing beneath it moves.
 */
export function PlaceBar({
  tide,
  classes,
  placeLabel = "Place here",
}: {
  readonly tide: Tide
  readonly classes: PlaceBarClasses
  readonly placeLabel?: string
}) {
  const { placing, placingTask } = tide
  if (placing?.via !== "steps" || placing.start === null || placingTask === undefined) return null
  return (
    <PlaceBarBody
      key={placing.id}
      tide={tide}
      classes={classes}
      placeLabel={placeLabel}
      task={placingTask}
      start={placing.start}
    />
  )
}

function PlaceBarBody({
  tide,
  classes,
  placeLabel,
  task,
  start,
}: {
  readonly tide: Tide
  readonly classes: PlaceBarClasses
  readonly placeLabel: string
  readonly task: Task
  readonly start: number
}) {
  const input = useRef<HTMLInputElement>(null)
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") tide.cancel()
    if (event.key === "Enter" && event.target === input.current) {
      event.preventDefault()
      tide.place()
    }
  })
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
    const listen = (event: KeyboardEvent) => onKey(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])
  const blocker = tide.placing?.blocker

  return (
    <fieldset className={classes.bar} aria-label={`Place ${task.title}`}>
      <div className={classes.time} data-blocked={blocker === undefined ? undefined : ""}>
        <strong>{range(start, task.minutes)}</strong>
        <span>{blocker === undefined ? task.title : `Overlaps ${blocker.title}`}</span>
        <Slider.Root
          value={start}
          onValueChange={tide.moveTo}
          min={DAY_START}
          max={DAY_END - task.minutes}
          step={STEP}
          largeStep={60}
          className={classes.slider}
        >
          <Slider.Control>
            <Slider.Track>
              <Slider.Thumb
                inputRef={input}
                aria-label={`Start of ${task.title}`}
                aria-describedby="place-help"
                getAriaValueText={() => tide.placingText}
              />
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      </div>
      <span id="place-help" className="sr-only">
        Arrow keys move it, Enter places it, Escape cancels.
      </span>
      <button type="button" className={classes.button} onClick={() => tide.step(-STEP)}>
        Earlier
      </button>
      <button type="button" className={classes.button} onClick={() => tide.step(STEP)}>
        Later
      </button>
      <button type="button" className={classes.button} onClick={tide.cancel}>
        Cancel
      </button>
      <button type="button" className={classes.primary} onClick={tide.place}>
        {placeLabel}
      </button>
    </fieldset>
  )
}

/** The checkbox that completes a task. `children` draws its tick. */
export function DoneBox({
  tide,
  task,
  className,
  children,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly className: string | undefined
  readonly children: ReactNode
}) {
  return (
    <Checkbox.Root
      className={className}
      checked={task.done}
      onCheckedChange={(done) => tide.complete(task.id, done)}
      aria-label={`${task.title} done`}
      data-nodrag=""
    >
      {children}
    </Checkbox.Root>
  )
}

/** Start, pause, resume and stop for one task. The main button stays itself, so it keeps focus. */
export function TimerControls({
  tide,
  task,
  main,
  stop,
  startLabel = "Start focus",
  iconSize = 18,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly main: string | undefined
  readonly stop: string | undefined
  readonly startLabel?: string
  readonly iconSize?: number
}) {
  const active = tide.timer?.id === task.id
  const running = active && tide.running
  return (
    <>
      <button
        type="button"
        className={main}
        data-timer-main=""
        data-running={running ? "" : undefined}
        onClick={() => (running ? tide.pause() : tide.start(task.id))}
      >
        {running ? (
          <IconPlayerPauseFilled size={iconSize} aria-hidden="true" />
        ) : (
          <IconPlayerPlayFilled size={iconSize} aria-hidden="true" />
        )}
        {running ? "Pause" : active ? "Resume" : startLabel}
      </button>
      <button type="button" className={stop} disabled={!active} onClick={tide.stop}>
        <IconPlayerStopFilled size={iconSize} aria-hidden="true" />
        Stop
      </button>
    </>
  )
}

/** Runs the example day sixty times faster, to watch a task pass on the timeline. */
export function FastClock({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string | undefined
}) {
  return (
    <Toggle className={className} pressed={tide.fast} onPressedChange={tide.setFast}>
      {FAST}× clock
    </Toggle>
  )
}

const localDay = () => {
  const date = new Date()
  const two = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

const everyMinute = (notify: () => void) => {
  const timer = setInterval(notify, 60_000)
  return () => clearInterval(timer)
}

/** Today as `YYYY-MM-DD`: `built`, the day of the build, until the page runs in a browser. */
export const useToday = (built: string) => useSyncExternalStore(everyMinute, localDay, () => built)

/** Changes the page as one cross-fade, where the browser can and motion is welcome. */
export const crossfade = (update: () => void) => {
  if (!("startViewTransition" in document) || reducedMotion()) {
    update()
    return
  }
  const change = document.startViewTransition(() => flushSync(update))
  // A second change cuts the first one short, which is fine and not an error.
  change.ready.catch(() => undefined)
  change.finished.catch(() => undefined)
}

const onHash = (notify: () => void) => {
  window.addEventListener("hashchange", notify)
  return () => window.removeEventListener("hashchange", notify)
}

/** The view the page shows, kept in the address so a reload or a shared link returns to it. */
export const useView = <View extends string>(views: ReadonlyArray<View>, initial: View) => {
  const hash = useSyncExternalStore(
    onHash,
    () => window.location.hash.slice(1),
    () => "",
  )
  const view = views.find((entry) => entry === hash) ?? initial
  const show = (next: View) => {
    if (next === view) return
    window.history.pushState(null, "", next === initial ? window.location.pathname : `#${next}`)
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  }
  return [view, show] as const
}
