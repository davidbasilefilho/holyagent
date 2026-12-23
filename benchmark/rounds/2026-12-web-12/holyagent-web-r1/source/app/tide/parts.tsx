import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Form } from "@base-ui/react/form"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Toast } from "@base-ui/react/toast"
import { Toggle } from "@base-ui/react/toggle"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconMinus,
  IconPlayerTrackNextFilled,
  IconPlus,
  IconSelector,
  IconX,
} from "@tabler/icons-react"
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"

import { CATEGORIES } from "./data"
import {
  type CategoryId,
  DAY_END,
  DAY_START,
  formatLength,
  formatSpan,
  formatTime,
  isScheduled,
  MAX_MINUTES,
  STEP,
} from "./model"
import type { TideStore } from "./store"
import type { DragOptions, TaskDrag } from "./use-drag"
import { focusTask, type Tide } from "./use-tide"

import parts from "./parts.module.css"

// The parts every vision needs and draws in its own way: a vision passes its CSS module as `skin`,
// whose classes dress the bare structure of `parts.module.css`.

/** The classes of a vision's CSS module; `theme` carries its custom properties into portals. */
export type Skin = Readonly<Record<string, string>>

/** Joins the class names that are there. */
export const cx = (...names: ReadonlyArray<string | false | undefined>) =>
  names.filter(Boolean).join(" ")

/** Text for a screen reader only. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={parts.hidden}>{children}</span>
}

/** The messages of a vision: spoken updates, and toasts for what needs a look or an undo. */
export function Messages({ tide, skin }: { readonly tide: Tide; readonly skin: Skin }) {
  return (
    <>
      <output className={parts.hidden}>{tide.state.announcement}</output>
      <Toast.Provider toastManager={tide.store.toasts} limit={1}>
        <Toast.Portal>
          <Toast.Viewport className={cx(parts.toasts, skin["theme"], skin["toasts"])}>
            <ToastList skin={skin} />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </>
  )
}

function ToastList({ skin }: { readonly skin: Skin }) {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={cx(parts.toast, skin["toast"])}>
      <Toast.Content className={parts.toastContent}>
        <Toast.Title className={parts.toastTitle} render={<p />} />
        <Toast.Action className={cx(parts.toastAction, skin["toastAction"])} />
        <Toast.Close className={cx(parts.toastClose, skin["toastClose"])} aria-label="Dismiss">
          <IconX size={18} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

/** Lets the example day run a minute each second, to watch a session go by. */
export function FastForward({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string | undefined
}) {
  return (
    <Toggle
      className={className}
      pressed={tide.state.speed === 60}
      onPressedChange={(pressed) => tide.store.setSpeed(pressed ? 60 : 1)}
    >
      <IconPlayerTrackNextFilled size={14} aria-hidden="true" />
      Fast forward
    </Toggle>
  )
}

/**
 * The keyboard and tap way to place a task: arrow keys or the two step buttons move the preview, a
 * press on the timeline puts it there, Enter lands it and Escape leaves it where it was.
 */
export function PlacingBar({
  tide,
  drag,
  locate,
  skin,
  verb = "Put it here",
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly locate: DragOptions["locate"]
  readonly skin: Skin
  readonly verb?: string
}) {
  const held = tide.held?.mode === "keys" ? tide.held : undefined
  if (held === undefined || held.start === null) return null
  return (
    <PlacingControls
      key={held.task.id}
      tide={tide}
      drag={drag}
      locate={locate}
      skin={skin}
      verb={verb}
      id={held.task.id}
      title={held.task.title}
      minutes={held.task.minutes}
      start={held.start}
      overlap={held.overlap?.title}
    />
  )
}

function PlacingControls({
  tide,
  drag,
  locate,
  skin,
  verb,
  id,
  title,
  minutes,
  start,
  overlap,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly locate: DragOptions["locate"]
  readonly skin: Skin
  readonly verb: string
  readonly id: string
  readonly title: string
  readonly minutes: number
  readonly start: number
  readonly overlap: string | undefined
}) {
  const { store } = tide
  const bar = useRef<HTMLDivElement>(null)
  const confirm = useRef<HTMLButtonElement>(null)

  useEffect(() => confirm.current?.focus({ preventScroll: true }), [])

  // Keeps the preview in view while it moves.
  useEffect(() => {
    document
      .querySelector("[data-preview]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [start])

  // A press on the timeline moves the preview there instead of choosing what lies under it.
  const locateLatest = useRef(locate)
  useEffect(() => {
    locateLatest.current = locate
  })
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Node && bar.current?.contains(event.target) === true) return
      if (event.detail === 0) return
      const minute = locateLatest.current(event.clientX, event.clientY)
      if (minute === null) return
      event.preventDefault()
      event.stopPropagation()
      store.hold(minute)
      confirm.current?.focus({ preventScroll: true })
    }
    window.addEventListener("click", onClick, true)
    return () => window.removeEventListener("click", onClick, true)
  }, [store])

  const land = () => {
    const from = drag.rectOf(id)
    if (!store.place(id, start)) return
    drag.settleFrom(id, from)
    focusTask(id)
  }
  const cancel = () => {
    store.cancelPlacing()
    focusTask(id)
  }
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const step = {
      ArrowUp: -STEP,
      ArrowLeft: -STEP,
      ArrowDown: STEP,
      ArrowRight: STEP,
      PageUp: -60,
      PageDown: 60,
    }[event.key]
    if (step !== undefined) {
      event.preventDefault()
      store.hold(start + step)
    } else if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  }

  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={`Place ${title}`}
      tabIndex={-1}
      className={cx(parts.placing, skin["placing"])}
      onKeyDown={onKeyDown}
    >
      <p className={parts.placingText}>
        <strong className={skin["placingTime"]}>{formatSpan(start, minutes)}</strong>
        <span>{overlap === undefined ? title : `Overlaps ${overlap}`}</span>
      </p>
      <div className={parts.placingButtons}>
        <Button
          className={cx(parts.square, skin["quiet"])}
          aria-label="15 minutes earlier"
          onClick={() => store.hold(start - STEP)}
        >
          <IconChevronLeft size={20} aria-hidden="true" />
        </Button>
        <Button
          className={cx(parts.square, skin["quiet"])}
          aria-label="15 minutes later"
          onClick={() => store.hold(start + STEP)}
        >
          <IconChevronRight size={20} aria-hidden="true" />
        </Button>
        <Button
          ref={confirm}
          className={skin["primary"]}
          disabled={overlap !== undefined}
          focusableWhenDisabled
          onClick={land}
        >
          {verb}
        </Button>
        <Button className={skin["quiet"]} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / STEP },
  (_, index) => DAY_START + index * STEP,
)

/** The dialog that adds a task or edits one. */
export function TaskEditor({
  tide,
  skin,
  mark,
  waitingName = "Not scheduled yet",
  preview,
}: {
  readonly tide: Tide
  readonly skin: Skin
  /** How the vision marks a category: a square, an icon, a shape. */
  readonly mark: (category: CategoryId) => ReactNode
  readonly waitingName?: string
  /** What the task will look like on this vision's timeline, drawn from the form as it stands. */
  readonly preview?: (category: CategoryId, minutes: number) => ReactNode
}) {
  const { store, state } = tide
  const { open, nonce, taskId } = state.editor
  const title = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) store.closeEditor()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(parts.backdrop, skin["theme"], skin["backdrop"])} />
        <Dialog.Popup
          className={cx(parts.dialog, skin["theme"], skin["dialog"])}
          initialFocus={title}
        >
          <Dialog.Title className={skin["dialogTitle"]}>
            {taskId === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <EditorForm
            key={nonce}
            store={store}
            task={state.tasks.find((task) => task.id === taskId)}
            titleRef={title}
            skin={skin}
            mark={mark}
            waitingName={waitingName}
            preview={preview}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function EditorForm({
  store,
  task,
  titleRef,
  skin,
  mark,
  waitingName,
  preview,
}: {
  readonly store: TideStore
  readonly task: Tide["selected"]
  readonly titleRef: React.RefObject<HTMLInputElement | null>
  readonly skin: Skin
  readonly mark: (category: CategoryId) => ReactNode
  readonly waitingName: string
  readonly preview: ((category: CategoryId, minutes: number) => ReactNode) | undefined
}) {
  const id = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(
    task !== undefined && isScheduled(task) ? String(task.start) : "none",
  )
  const [titleError, setTitleError] = useState<string>()
  const [startError, setStartError] = useState<string>()
  const startTrigger = useRef<HTMLButtonElement>(null)

  const starts = [
    { value: "none", label: waitingName },
    ...STARTS.filter((minute) => minute + minutes <= DAY_END).map((minute) => ({
      value: String(minute),
      label: formatTime(minute),
    })),
  ]

  const save = () => {
    const name = title.trim()
    if (name === "") {
      setTitleError("Give the task a name.")
      titleRef.current?.focus()
      return
    }
    const draft = { title: name, category, minutes, start: start === "none" ? null : Number(start) }
    if (task === undefined) {
      const added = store.add(draft)
      if ("error" in added) {
        setStartError(`${added.error} Pick another time.`)
        startTrigger.current?.focus()
        return
      }
    } else {
      const error = store.update(task.id, draft)
      if (error !== undefined) {
        setStartError(`${error} Pick another time.`)
        startTrigger.current?.focus()
        return
      }
    }
    store.closeEditor()
  }

  return (
    <Form
      className={cx(parts.form, skin["form"])}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field.Root className={cx(parts.field, skin["field"])} invalid={titleError !== undefined}>
        <Field.Label className={skin["label"]}>Task</Field.Label>
        <div className={parts.control}>
          <Field.Control
            ref={titleRef}
            className={cx(parts.input, skin["input"])}
            value={title}
            maxLength={80}
            autoComplete="off"
            placeholder="What needs doing?"
            onValueChange={(value) => {
              setTitle(value)
              setTitleError(undefined)
            }}
          />
          <Field.Error className={skin["error"]} match={titleError !== undefined}>
            {titleError}
          </Field.Error>
        </div>
      </Field.Root>

      <div className={cx(parts.field, skin["field"])}>
        <span className={skin["label"]} id={`${id}-category`}>
          Category
        </span>
        <RadioGroup
          aria-labelledby={`${id}-category`}
          className={cx(parts.categories, skin["categories"])}
          value={category}
          onValueChange={(value: CategoryId) => setCategory(value)}
        >
          {CATEGORIES.map((option) => (
            <label key={option.id} className={cx(parts.category, skin["category"])}>
              <Radio.Root value={option.id} className={parts.radio} />
              {mark(option.id)}
              {option.name}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={cx(parts.field, skin["field"])}>
        <label className={skin["label"]} htmlFor={`${id}-minutes`}>
          Length
        </label>
        <NumberField.Root
          id={`${id}-minutes`}
          className={parts.control}
          value={minutes}
          min={STEP}
          max={MAX_MINUTES}
          step={STEP}
          snapOnStep
          onValueChange={(value) => {
            if (value !== null) setMinutes(value)
            setStartError(undefined)
          }}
        >
          <NumberField.Group className={cx(parts.stepper, skin["stepper"])}>
            <NumberField.Decrement
              className={cx(parts.square, skin["quiet"])}
              aria-label="15 minutes shorter"
            >
              <IconMinus size={18} aria-hidden="true" />
            </NumberField.Decrement>
            <NumberField.Input className={cx(parts.input, parts.minutes, skin["input"])} />
            <NumberField.Increment
              className={cx(parts.square, skin["quiet"])}
              aria-label="15 minutes longer"
            >
              <IconPlus size={18} aria-hidden="true" />
            </NumberField.Increment>
            <span className={parts.unit}>
              minutes{minutes >= 60 ? `, ${formatLength(minutes)}` : ""}
            </span>
          </NumberField.Group>
        </NumberField.Root>
      </div>

      <div className={cx(parts.field, skin["field"])}>
        <Select.Root
          items={starts}
          value={start}
          onValueChange={(value) => {
            if (value !== null) setStart(value)
            setStartError(undefined)
          }}
        >
          <Select.Label className={skin["label"]}>Starts at</Select.Label>
          <div className={parts.control}>
            <Select.Trigger
              ref={startTrigger}
              className={cx(parts.input, parts.select, skin["input"])}
              aria-describedby={startError === undefined ? undefined : `${id}-start-error`}
              aria-invalid={startError !== undefined}
            >
              <Select.Value />
              <Select.Icon className={parts.selectIcon}>
                <IconSelector size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            {startError === undefined ? null : (
              <p className={skin["error"]} id={`${id}-start-error`} role="alert">
                {startError}
              </p>
            )}
          </div>
          <Select.Portal>
            <Select.Positioner
              className={cx(parts.selectPositioner, skin["theme"])}
              sideOffset={6}
              alignItemWithTrigger={false}
            >
              <Select.Popup className={cx(parts.selectPopup, skin["selectPopup"])}>
                <Select.List className={parts.selectList}>
                  {starts.map((option) => (
                    <Select.Item
                      key={option.value}
                      value={option.value}
                      className={cx(parts.selectItem, skin["selectItem"])}
                    >
                      <Select.ItemText>{option.label}</Select.ItemText>
                      <Select.ItemIndicator className={parts.selectIcon}>
                        <IconCheck size={16} aria-hidden="true" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </div>

      {preview === undefined ? null : preview(category, minutes)}

      <div className={cx(parts.formActions, skin["formActions"])}>
        <Button type="submit" className={skin["primary"]}>
          {task === undefined ? "Add task" : "Save changes"}
        </Button>
        <Dialog.Close className={skin["quiet"]}>Cancel</Dialog.Close>
      </div>
    </Form>
  )
}
