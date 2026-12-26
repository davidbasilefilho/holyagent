"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconX } from "@tabler/icons-react"
import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"

import type { Category } from "./data"
import { isMotionReduced } from "./motion"
import { usePlanner } from "./planner"
import { TaskForm } from "./task-form"
import { DAY_END, formatSpan, QUARTER } from "./time"

/** The class names of a vision's CSS module; each shared part names the ones it reads. */
export type Styles = Readonly<Record<string, string>>

/** A button that shows only an icon: its name is read out, and shown on hover and focus. */
export function IconButton({
  label,
  tip,
  children,
  ...props
}: ComponentProps<"button"> & {
  readonly label: string
  /** The class of the tooltip. */
  readonly tip: string | undefined
  readonly children: ReactNode
}) {
  const { root } = usePlanner()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={350} {...props} aria-label={label}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal container={root}>
        <Tooltip.Positioner sideOffset={8} collisionPadding={8} style={{ zIndex: 60 }}>
          <Tooltip.Popup className={tip}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

function NoticeList({ styles }: { readonly styles: Styles }) {
  const { notice, undo } = usePlanner()
  const { toasts, add, close } = Toast.useToastManager()
  const shown = useRef<number | null>(null)

  useEffect(() => {
    if ((notice?.key ?? null) === shown.current) return
    shown.current = notice?.key ?? null
    if (notice === null) close("notice")
    else
      add({
        id: "notice",
        title: notice.text,
        ...(notice.undo ? { actionProps: { children: "Undo", onClick: undo } } : {}),
      })
  }, [notice, add, close, undo])

  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles["toast"]}>
      <Toast.Title className={styles["toastText"]} render={<p />} />
      {notice?.undo === true && <Toast.Action className={styles["toastAction"]} />}
      {/* It can always be seen and pressed here, so it is never hidden from a screen reader. */}
      <Toast.Close className={styles["toastClose"]} aria-label="Dismiss" aria-hidden={false}>
        <IconX size={16} aria-hidden="true" />
      </Toast.Close>
    </Toast.Root>
  ))
}

/** What just happened, with an undo where one helps. Reads `toasts`, `toast` and `toast*`. */
export function Notices({ styles }: { readonly styles: Styles }) {
  const { root } = usePlanner()
  return (
    <Toast.Provider limit={1} timeout={6000}>
      <Toast.Portal container={root}>
        <Toast.Viewport className={styles["toasts"]}>
          <NoticeList styles={styles} />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

/** The dialog that adds or edits a task. Reads `backdrop`, `dialog`, `dialogTitle` and the form's. */
export function TaskEditor({
  styles,
  mark,
}: {
  readonly styles: Styles
  readonly mark: (category: Category) => ReactNode
}) {
  const { editor, closeEditor, root } = usePlanner()
  const first = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => !open && closeEditor()}>
      <Dialog.Portal container={root}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Popup className={styles["dialog"]} initialFocus={first}>
          <Dialog.Title className={styles["dialogTitle"]}>
            {editor.task === null ? "New task" : "Edit task"}
          </Dialog.Title>
          <TaskForm key={editor.key} styles={styles} mark={mark} titleRef={first} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const KEYS: Readonly<Record<string, number>> = {
  ArrowUp: -QUARTER,
  ArrowLeft: -QUARTER,
  ArrowDown: QUARTER,
  ArrowRight: QUARTER,
  PageUp: -60,
  PageDown: 60,
  Home: -DAY_END,
  End: DAY_END,
}

/**
 * The outline of the slot a task is being placed in, worked with the arrow keys: a slider whose
 * value is the start time. It stays in view as it moves.
 */
export function PlacingSlot({
  className,
  style,
  children,
}: {
  readonly className?: string | undefined
  readonly style?: CSSProperties | undefined
  readonly children?: ReactNode
}) {
  const { placing, placeAt, placeEnd, dayStart } = usePlanner()
  const ref = useRef<HTMLDivElement>(null)
  const start = placing?.start
  useEffect(() => {
    if (start === undefined) return
    ref.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: isMotionReduced() ? "instant" : "smooth",
    })
  }, [start])
  if (placing === null) return null
  const { task, blocker } = placing

  const onKeyDown = (event: KeyboardEvent) => {
    const step = KEYS[event.key]
    if (step !== undefined) placeAt(placing.start + step)
    else if (event.key === "Enter" || event.key === " ") placeEnd(true)
    else if (event.key === "Escape") placeEnd(false)
    else return
    event.preventDefault()
  }

  return (
    <div
      ref={ref}
      data-blocked={blocker === undefined ? undefined : ""}
      className={className}
      style={style}
    >
      <input
        type="range"
        data-placing=""
        className="placing-input"
        aria-label={`Start of ${task.title}`}
        aria-valuetext={`${formatSpan(placing.start, task.duration)}, ${
          blocker === undefined ? "free" : `overlaps ${blocker.title}`
        }`}
        min={dayStart}
        max={DAY_END - task.duration}
        step={QUARTER}
        value={placing.start}
        onChange={(event) => placeAt(event.target.valueAsNumber)}
        onKeyDown={onKeyDown}
      />
      {children}
    </div>
  )
}

/**
 * The buttons that go with {@link PlacingSlot}, so a task can be placed by tapping too. Reads
 * `placingBar`, `placingText`, `placingActions`, `button` and `primary`.
 */
export function PlacingBar({ styles }: { readonly styles: Styles }) {
  const { placing, placeAt, placeEnd } = usePlanner()
  if (placing === null) return null
  const { task, start, blocker } = placing
  return (
    <fieldset className={styles["placingBar"]}>
      <legend className="sr-only">Place {task.title}</legend>
      <p className={styles["placingText"]}>
        <strong>{formatSpan(start, task.duration)}</strong>{" "}
        <span>{blocker === undefined ? task.title : `Overlaps ${blocker.title}`}</span>
      </p>
      <div className={styles["placingActions"]}>
        <button type="button" className={styles["button"]} onClick={() => placeAt(start - QUARTER)}>
          Earlier
        </button>
        <button type="button" className={styles["button"]} onClick={() => placeAt(start + QUARTER)}>
          Later
        </button>
        <button type="button" className={styles["button"]} onClick={() => placeEnd(false)}>
          Cancel
        </button>
        <button
          type="button"
          className={styles["primary"]}
          aria-disabled={blocker !== undefined}
          onClick={() => placeEnd(true)}
        >
          Place here
        </button>
      </div>
    </fieldset>
  )
}

/** Keeps the open view in the address, so a reload or a shared link opens the same one. */
export const useView = <View extends string>(views: ReadonlyArray<View>, usual: View) => {
  const [view, setView] = useState<View>(
    () => views.find((name) => window.location.hash === `#${name}`) ?? usual,
  )
  const show = (next: View) => {
    setView(next)
    const { pathname, search } = window.location
    window.history.replaceState(
      window.history.state,
      "",
      next === usual ? pathname + search : `#${next}`,
    )
  }
  return [view, show] as const
}
