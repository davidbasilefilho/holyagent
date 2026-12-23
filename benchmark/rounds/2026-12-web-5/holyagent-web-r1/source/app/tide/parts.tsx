"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Form } from "@base-ui/react/form"
import { Menu } from "@base-ui/react/menu"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Toast } from "@base-ui/react/toast"
import {
  IconCheck,
  IconChevronDown,
  IconDots,
  IconMinus,
  IconPlus,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react"
import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import "./parts.css"
import {
  CATEGORIES,
  CATEGORY_NAME,
  type Category,
  DAY_END,
  DAY_START,
  STEP,
  type Task,
} from "./data"
import {
  actionsFor,
  conflictAt,
  type Draft,
  PlannerProvider,
  usePlanner,
  type Vocabulary,
} from "./planner"
import { clock, duration, span } from "./time"

// The parts every vision needs but none is about: the editor, the notices, the bar that places a
// task without dragging, and a task's menu. They carry structure and behavior only. Each vision
// draws them its own way through their `data-part` names.

interface Look {
  /** Where popups render, so they keep the vision's colors and type. */
  readonly container: HTMLElement | null
  /** How the vision marks a category. */
  readonly mark: (category: Category) => ReactNode
}

const LookContext = createContext<Look>({ container: null, mark: () => null })

/** The element popups of this vision render into. */
export const useContainer = () => use(LookContext).container

/** The frame of a vision: its state, its theme and the parts that float over it. */
export function Shell({
  className,
  words,
  mark,
  children,
}: {
  readonly className: string
  readonly words: Vocabulary
  readonly mark: (category: Category) => ReactNode
  readonly children: ReactNode
}) {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  return (
    <PlannerProvider
      words={words}
      fallback={
        <div className={className} aria-busy="true">
          <main className="sr-only">
            <h1>Tide</h1>
            <p>Opening your day.</p>
          </main>
        </div>
      }
    >
      <div className={className} data-shell="">
        <LookContext value={{ container, mark }}>
          {children}
          <PlacingBar />
          <TaskEditor />
          <Notices />
        </LookContext>
        <div ref={setContainer} data-part="portals" />
      </div>
    </PlannerProvider>
  )
}

function Notices() {
  const { toasts } = Toast.useToastManager()
  const container = useContainer()
  return (
    <Toast.Portal container={container}>
      <Toast.Viewport data-part="notices">
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} data-part="notice" swipeDirection="down">
            <Toast.Content data-part="notice-content">
              <Toast.Title data-part="notice-title" render={<p />} />
              {toast.actionProps === undefined ? null : <Toast.Action data-part="notice-action" />}
              <Toast.Close data-part="notice-close" aria-label="Dismiss">
                <IconX size={18} aria-hidden="true" />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

const KEY_STEPS: Readonly<Record<string, number>> = {
  ArrowUp: -STEP,
  ArrowLeft: -STEP,
  ArrowDown: STEP,
  ArrowRight: STEP,
  PageUp: -60,
  PageDown: 60,
}

function PlacingControls({
  task,
  start,
  conflict,
}: {
  readonly task: Task
  readonly start: number
  readonly conflict: Task | null
}) {
  const planner = usePlanner()
  const place = useRef<HTMLButtonElement>(null)
  const bar = useRef<HTMLFieldSetElement>(null)
  useEffect(() => {
    place.current?.focus({ preventScroll: true })
    // A menu that led here hands the focus back to its button as it closes, so take it once more.
    const again = setTimeout(() => {
      if (bar.current?.contains(document.activeElement) === false)
        place.current?.focus({ preventScroll: true })
    }, 120)
    return () => clearTimeout(again)
  }, [task.id])
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const step = KEY_STEPS[event.key]
    if (step !== undefined) {
      event.preventDefault()
      planner.placeAt(start + step)
    } else if (event.key === "Escape") {
      event.preventDefault()
      planner.cancelPlacing()
    }
  })
  useEffect(() => {
    const element = bar.current
    element?.addEventListener("keydown", onKeyDown)
    return () => element?.removeEventListener("keydown", onKeyDown)
  }, [])
  return (
    <fieldset ref={bar} data-part="placing" aria-label={`Place ${task.title}`}>
      <p data-part="placing-text">
        <strong>{task.title}</strong>
        <span data-conflict={conflict === null ? undefined : ""}>
          {conflict === null ? span(start, task.minutes) : `Overlaps ${conflict.title}`}
        </span>
      </p>
      <div data-part="placing-steps">
        <Button
          data-part="icon-button"
          aria-label="15 minutes earlier"
          onClick={() => planner.placeAt(start - STEP)}
        >
          <IconMinus size={18} aria-hidden="true" />
        </Button>
        <span data-part="placing-time" aria-hidden="true">
          {clock(start)}
        </span>
        <Button
          data-part="icon-button"
          aria-label="15 minutes later"
          onClick={() => planner.placeAt(start + STEP)}
        >
          <IconPlus size={18} aria-hidden="true" />
        </Button>
      </div>
      <Button data-part="quiet" onClick={planner.cancelPlacing}>
        Cancel
      </Button>
      <Button ref={place} data-part="primary" onClick={planner.confirmPlacing}>
        Place here
      </Button>
    </fieldset>
  )
}

/** The bar that moves a task along the day by steps: the keyboard's and the tap's way to drag. */
function PlacingBar() {
  const { placing } = usePlanner()
  return placing === null ? null : <PlacingControls {...placing} />
}

/** Keeps the slot being placed in view, by the vision's own way of scrolling. */
export const usePlacingInView = (reveal: (start: number) => void) => {
  const { placing } = usePlanner()
  const latest = useRef(reveal)
  useEffect(() => {
    latest.current = reveal
  })
  const start = placing?.start
  useEffect(() => {
    if (start !== undefined) latest.current(start)
  }, [start])
}

const LENGTHS = [15, 30, 45, 60, 75, 90, 120] as const

const QUARTERS = Array.from(
  { length: (DAY_END - DAY_START) / STEP },
  (_, index) => DAY_START + index * STEP,
)

function EditorForm({
  task,
  titleRef,
}: {
  readonly task: Task | null
  readonly titleRef: RefObject<HTMLInputElement | null>
}) {
  const planner = usePlanner()
  const { container, mark } = use(LookContext)
  const [draft, setDraft] = useState<Draft>({
    title: task?.title ?? "",
    category: task?.category ?? "deep",
    minutes: task?.minutes ?? 30,
    start: task?.start ?? null,
  })
  const [tried, setTried] = useState(false)
  const startRef = useRef<HTMLButtonElement>(null)

  const conflict =
    draft.start === null
      ? null
      : conflictAt(planner.tasks, draft.start, draft.minutes, task?.id ?? "")
  const late = draft.start !== null && draft.start + draft.minutes > DAY_END
  const titleError = draft.title.trim() === "" ? "Give the task a name." : null
  const startError =
    conflict === null
      ? late
        ? "That runs past midnight. Pick an earlier time."
        : null
      : `Overlaps “${conflict.title}” at ${clock(conflict.start ?? 0)}. Pick another time.`

  const lengths = LENGTHS.some((length) => length === draft.minutes)
    ? [...LENGTHS]
    : [...LENGTHS, draft.minutes].toSorted((a, b) => a - b)
  const items = [
    { value: null, label: `Not yet, keep in ${planner.words.waiting}` },
    ...QUARTERS.map((minute) => ({ value: minute, label: clock(minute) })),
  ]

  const submit = () => {
    setTried(true)
    if (titleError !== null) return titleRef.current?.focus()
    if (startError !== null) return startRef.current?.focus()
    planner.save({ ...draft, title: draft.title.trim() }, { id: task?.id })
    planner.closeEditor()
  }

  return (
    <Form
      data-part="form"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Field.Root data-part="field" invalid={tried && titleError !== null}>
        <Field.Label data-part="label">Task</Field.Label>
        <Field.Control
          ref={titleRef}
          data-part="input"
          autoComplete="off"
          placeholder="What needs doing?"
          value={draft.title}
          onValueChange={(title) => setDraft((current) => ({ ...current, title }))}
        />
        <Field.Error data-part="error" match={tried && titleError !== null}>
          {titleError}
        </Field.Error>
      </Field.Root>

      <div data-part="field">
        <span data-part="label" id="editor-length">
          Length
        </span>
        <RadioGroup
          data-part="choices"
          aria-labelledby="editor-length"
          value={draft.minutes}
          onValueChange={(minutes) => setDraft((current) => ({ ...current, minutes }))}
        >
          {lengths.map((length) => (
            <Radio.Root key={length} value={length} data-part="choice">
              {duration(length)}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div data-part="field">
        <span data-part="label" id="editor-category">
          Category
        </span>
        <RadioGroup
          data-part="choices"
          aria-labelledby="editor-category"
          value={draft.category}
          onValueChange={(category) => setDraft((current) => ({ ...current, category }))}
        >
          {CATEGORIES.map((category) => (
            <Radio.Root key={category} value={category} data-part="choice">
              {mark(category)}
              {CATEGORY_NAME[category]}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <Field.Root data-part="field" invalid={startError !== null}>
        <Select.Root
          items={items}
          value={draft.start}
          onValueChange={(start) => setDraft((current) => ({ ...current, start }))}
        >
          <Select.Label data-part="label">Starts at</Select.Label>
          <Select.Trigger ref={startRef} data-part="input" data-select="">
            <Select.Value />
            <Select.Icon data-part="select-icon">
              <IconChevronDown size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal container={container}>
            <Select.Positioner data-part="positioner" sideOffset={6} alignItemWithTrigger={false}>
              <Select.Popup data-part="menu">
                <Select.List data-part="select-list">
                  {items.map((item) => {
                    const taken =
                      item.value !== null &&
                      conflictAt(planner.tasks, item.value, STEP, task?.id ?? "") !== null
                    return (
                      <Select.Item
                        key={item.label}
                        value={item.value}
                        disabled={taken}
                        data-part="menu-item"
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                        {taken ? <span data-part="taken">taken</span> : null}
                        <Select.ItemIndicator>
                          <IconCheck size={16} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    )
                  })}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <Field.Error data-part="error" match={startError !== null}>
          {startError}
        </Field.Error>
      </Field.Root>

      <div data-part="form-actions">
        <Dialog.Close data-part="quiet">Cancel</Dialog.Close>
        <Button type="submit" data-part="primary">
          {task === null ? "Add task" : "Save task"}
        </Button>
      </div>
    </Form>
  )
}

/** The dialog that adds a task, or edits the one it was opened on. */
function TaskEditor() {
  const { editor, closeEditor } = usePlanner()
  const container = useContainer()
  const titleRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => (open ? undefined : closeEditor())}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop data-part="backdrop" />
        <Dialog.Popup data-part="dialog" initialFocus={titleRef}>
          <Dialog.Title data-part="dialog-title">
            {editor.task === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <EditorForm key={editor.turn} task={editor.task} titleRef={titleRef} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** A task's actions behind one small button, for rows with no room to lay them out. */
export function TaskMenu({
  task,
  className,
  Icon = IconDots,
}: {
  readonly task: Task
  readonly className?: string | undefined
  readonly Icon?: TablerIcon
}) {
  const planner = usePlanner()
  const container = useContainer()
  return (
    <Menu.Root>
      <Menu.Trigger className={className} aria-label={`Actions for ${task.title}`}>
        <Icon size={18} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal container={container}>
        <Menu.Positioner data-part="positioner" align="end" sideOffset={6}>
          <Menu.Popup data-part="menu">
            {actionsFor(planner, task).map(({ key, label, icon: ActionIcon, run }) => (
              <Menu.Item key={key} data-part="menu-item" onClick={run}>
                <ActionIcon size={18} aria-hidden="true" />
                {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
