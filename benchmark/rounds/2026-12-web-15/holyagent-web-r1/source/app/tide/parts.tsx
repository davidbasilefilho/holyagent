"use client"

import { Button } from "@base-ui/react/button"
import { Menu } from "@base-ui/react/menu"
import { ScrollArea } from "@base-ui/react/scroll-area"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconBook,
  IconBriefcase,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconHeartbeat,
  IconHome,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerTrackNext,
  IconRotate,
  IconArrowsMove,
  IconTrash,
  type Icon,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { type CategoryId, SLOT, type Task } from "./data"
import { describePlacing, type Planner } from "./planner"
import { clock } from "./time"
import { focusOnTask } from "./use-placing"

import styles from "./parts.module.css"

export const CATEGORY_ICON: Readonly<Record<CategoryId, Icon>> = {
  work: IconBriefcase,
  admin: IconMail,
  health: IconHeartbeat,
  home: IconHome,
  learning: IconBook,
}

/** Text for a screen reader only. */
export const Hidden = ({ children }: { readonly children: ReactNode }) => (
  <span className={styles.hidden}>{children}</span>
)

/** What a vision calls the place where unscheduled tasks wait and the act of leaving it. */
export interface Words {
  readonly schedule: string
  readonly back: string
}

export interface TaskAction {
  readonly key: "done" | "focus" | "move" | "back" | "edit" | "remove"
  readonly label: string
  readonly Icon: Icon
  readonly run: () => void
}

const focusUndo = () => {
  requestAnimationFrame(() => {
    const buttons = [...document.querySelectorAll<HTMLElement>("[data-undo]")]
    buttons.find((button) => button.checkVisibility())?.focus({ preventScroll: true })
  })
}

/** Everything that can be done with a task, in the order every vision lists it. */
export const taskActions = (
  { dispatch, session, running }: Planner,
  task: Task,
  words: Words,
  onEdit: (id: string) => void,
): ReadonlyArray<TaskAction> => {
  const { id, done } = task
  const focusing = session?.taskId === id
  return [
    {
      key: "done",
      label: done ? "Reopen" : "Mark done",
      Icon: done ? IconRotate : IconCheck,
      run: () => dispatch({ type: "toggleDone", id }),
    },
    ...(done
      ? []
      : [
          {
            key: "focus" as const,
            label: focusing ? (running ? "Pause" : "Resume") : "Start focus",
            Icon: focusing && running ? IconPlayerPause : IconPlayerPlay,
            run: () =>
              dispatch(focusing ? { type: running ? "pause" : "resume" } : { type: "start", id }),
          },
        ]),
    {
      key: "move",
      label: task.start === null ? words.schedule : "Move",
      Icon: task.start === null ? IconCalendarPlus : IconArrowsMove,
      run: () => dispatch({ type: "begin", id, held: false }),
    },
    ...(task.start === null
      ? []
      : [
          {
            key: "back" as const,
            label: words.back,
            Icon: IconArrowBackUp,
            run: () => dispatch({ type: "unschedule", id }),
          },
        ]),
    { key: "edit", label: "Edit", Icon: IconPencil, run: () => onEdit(id) },
    {
      key: "remove",
      label: "Remove",
      Icon: IconTrash,
      run: () => {
        dispatch({ type: "remove", id })
        focusUndo()
      },
    },
  ]
}

type Anchor = Element | { readonly getBoundingClientRect: () => DOMRect }

/** The state of the one menu of a vision: whose actions it lists and what it opens from. */
export const useTaskMenu = () => {
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState<{ readonly id: string; readonly anchor: Anchor } | null>(
    null,
  )
  return {
    open,
    setOpen,
    target,
    /** Opens the menu under a button. */
    openFrom: (id: string) => (event: ReactMouseEvent<HTMLElement>) => {
      setTarget({ id, anchor: event.currentTarget })
      setOpen(true)
    },
    /** Opens the menu where a secondary press landed. */
    openAt: (id: string) => (event: ReactMouseEvent<HTMLElement>) => {
      event.preventDefault()
      const box = new DOMRect(event.clientX, event.clientY, 0, 0)
      setTarget({ id, anchor: { getBoundingClientRect: () => box } })
      setOpen(true)
    },
  }
}

export type TaskMenuState = ReturnType<typeof useTaskMenu>

/** The actions of a task as a menu, opened from its button or by a secondary press on it. */
export function TaskMenu({
  planner,
  menu,
  words,
  onEdit,
  theme = "",
}: {
  readonly planner: Planner
  readonly menu: TaskMenuState
  readonly words: Words
  readonly onEdit: (id: string) => void
  readonly theme?: string | undefined
}) {
  const task = planner.tasks.find(({ id }) => id === menu.target?.id)
  const chosen = useRef<TaskAction["key"] | null>(null)
  return (
    <Menu.Root
      open={menu.open && task !== undefined}
      onOpenChange={(open) => {
        if (open) chosen.current = null
        menu.setOpen(open)
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          className={`${theme} ${styles.positioner}`}
          anchor={menu.target?.anchor ?? null}
          side="bottom"
          align="start"
          sideOffset={4}
        >
          <Menu.Popup
            className={styles.menu}
            aria-label={task === undefined ? "Task" : `Actions for ${task.title}`}
            finalFocus={() => {
              // An action that opens something moves the focus there itself.
              const { current } = chosen
              chosen.current = null
              if (current === "remove" || current === "move" || current === "edit") return false
              if (menu.target !== null) focusOnTask(menu.target.id)
              return false
            }}
          >
            {task === undefined
              ? null
              : taskActions(planner, task, words, onEdit).map(({ key, label, Icon, run }) => (
                  <Menu.Item
                    key={key}
                    className={styles.menuItem}
                    onClick={() => {
                      chosen.current = key
                      run()
                    }}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </Menu.Item>
                ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/**
 * The controls of a task that is picked up without a drag. They take the keyboard focus, so Enter
 * places the task where the arrow keys brought it, and they give a finger the same steps.
 */
export function PlacingBar({
  planner,
  className,
  earlier = <IconChevronUp size={20} aria-hidden="true" />,
  later = <IconChevronDown size={20} aria-hidden="true" />,
  children,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
  readonly earlier?: ReactNode
  readonly later?: ReactNode
  readonly children?: ReactNode
}) {
  const { placing, placingTask, dispatch } = planner
  const primary = useRef<HTMLButtonElement>(null)
  // The next frame: on a phone the timeline may only now come into view.
  useEffect(() => {
    const frame = requestAnimationFrame(() => primary.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [])
  if (placing === null || placingTask === undefined || placing.start === null) return null
  const leave = (type: "commit" | "cancel") => () => {
    dispatch({ type })
    if (type === "cancel" || placing.blockedBy === null) focusOnTask(placingTask.id)
  }
  return (
    <fieldset
      className={`${styles.bar} ${className ?? ""}`}
      aria-label={`Place ${placingTask.title}`}
      data-placing-bar=""
    >
      {children}
      <Button
        data-step=""
        aria-label="15 minutes earlier"
        onClick={() => dispatch({ type: "nudge", delta: -SLOT })}
      >
        {earlier}
      </Button>
      <Button
        data-step=""
        aria-label="15 minutes later"
        onClick={() => dispatch({ type: "nudge", delta: SLOT })}
      >
        {later}
      </Button>
      <Button ref={primary} data-primary="" onClick={leave("commit")}>
        Place at {clock(placing.start)}
      </Button>
      <Button data-quiet="" onClick={leave("cancel")}>
        Cancel
      </Button>
      <output className={styles.hidden}>{describePlacing(planner)}</output>
    </fieldset>
  )
}

/** What the last action did, read out as it appears, with its undo. */
export function NoticeLine({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
}) {
  const { notice, dispatch } = planner
  return (
    <output className={className} data-tone={notice?.tone} data-empty={notice === null}>
      {notice === null ? null : (
        <>
          <span key={notice.id}>{notice.text}</span>
          {notice.undoable ? (
            <Button data-undo="" onClick={() => dispatch({ type: "undo" })}>
              Undo
            </Button>
          ) : null}
        </>
      )}
    </output>
  )
}

/** A part that scrolls, with a bar in the colours of the vision and a stop for the keyboard. */
export const Scroll = ({
  theme = "",
  children,
}: {
  readonly theme?: string | undefined
  readonly children: ReactNode
}) => (
  <ScrollArea.Root className={`${theme} ${styles.scroll}`}>
    <ScrollArea.Viewport className={styles.view}>{children}</ScrollArea.Viewport>
    <ScrollArea.Scrollbar className={styles.scrollbar}>
      <ScrollArea.Thumb className={styles.thumb} />
    </ScrollArea.Scrollbar>
  </ScrollArea.Root>
)

/** A button that shows only an icon, with its name in a tooltip on hover and focus. */
export function IconButton({
  label,
  theme = "",
  children,
  ...props
}: {
  readonly label: string
  readonly theme?: string | undefined
} & Omit<ComponentProps<typeof Button>, "aria-label">) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={400} render={<Button aria-label={label} {...props} />}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner className={`${theme} ${styles.positioner}`} sideOffset={8}>
          <Tooltip.Popup className={styles.tooltip}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/**
 * The state and the handlers of the timer's controls. Stop leaves with the session, so it hands
 * the focus to the main control, which stays.
 */
export const useTimerControls = ({ dispatch, session, running, focusTask }: Planner) => {
  const main = useRef<HTMLButtonElement>(null)
  const active = session !== null
  return {
    main,
    active,
    running,
    label: active ? (running ? "Pause" : "Resume") : "Start focus",
    Icon: running ? IconPlayerPause : IconPlayerPlay,
    toggle: () => {
      if (active) dispatch({ type: running ? "pause" : "resume" })
      else if (focusTask !== undefined) dispatch({ type: "start", id: focusTask.id })
    },
    stop: () => {
      dispatch({ type: "stop" })
      main.current?.focus()
    },
  }
}

/** Runs the clock sixty times faster, so a session can be watched to its end. */
export function FastForward({
  planner,
  className,
  theme,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
  readonly theme?: string | undefined
}) {
  return (
    <IconButton
      className={className}
      theme={theme}
      aria-pressed={planner.fast}
      label="Run the clock 60× faster"
      onClick={() => planner.dispatch({ type: "toggleFast" })}
    >
      <IconPlayerTrackNext size={20} aria-hidden="true" />
    </IconButton>
  )
}

const HASH_EVENT = "tide:view"
const watchHash = (notify: () => void) => {
  window.addEventListener("hashchange", notify)
  window.addEventListener(HASH_EVENT, notify)
  return () => {
    window.removeEventListener("hashchange", notify)
    window.removeEventListener(HASH_EVENT, notify)
  }
}

/** The view on show, kept in the address so a reload or a shared link opens the same one. */
export const useHashView = <View extends string>(views: ReadonlyArray<View>, initial: View) => {
  const hash = useSyncExternalStore(
    watchHash,
    () => window.location.hash.slice(1),
    () => "",
  )
  const view = views.find((name) => name === hash) ?? initial
  const show = (next: View) => {
    window.history.replaceState(null, "", next === initial ? window.location.pathname : `#${next}`)
    window.dispatchEvent(new Event(HASH_EVENT))
  }
  return [view, show] as const
}

/** Whether a media query holds; false while the page is still static HTML. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", notify)
      return () => media.removeEventListener("change", notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
