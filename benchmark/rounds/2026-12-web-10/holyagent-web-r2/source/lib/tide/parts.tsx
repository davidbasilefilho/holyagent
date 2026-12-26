"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Progress } from "@base-ui/react/progress"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Switch } from "@base-ui/react/switch"
import {
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconMinus,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"

import { CATEGORIES, type CategoryId, DAY_END, DAY_START, type Task } from "./data"
import { type Planner, whyNot } from "./planner"
import { clockTime, SLOT, spanOf } from "./time"

import base from "./parts.module.css"

// The behaviour every vision shares and none should have to reinvent: the form, the keyboard's way
// to place a task and the message strip. Each part takes the vision's own CSS module, which gives
// it its whole look, so nothing here decides how a vision appears.

/** A vision's CSS module. */
export type Styles = Readonly<Record<string, string>>

/** Joins the shared structure and a vision's own module: each part gets the classes of both. */
export const composeStyles = (vision: Styles, ...themes: ReadonlyArray<string>): Styles => {
  const names = new Set([...Object.keys(base), ...Object.keys(vision)])
  const joined = Object.fromEntries(
    [...names].map((name) => [name, [base[name], vision[name]].filter(Boolean).join(" ")]),
  )
  return { ...joined, theme: [joined["theme"], ...themes].join(" ") }
}

/** Moves the focus to a task, once the change that moved it has rendered. */
export const focusTask = (id: string) => {
  requestAnimationFrame(() => {
    const candidates = document.querySelectorAll<HTMLElement>(
      `[data-focus-task="${CSS.escape(id)}"]`,
    )
    const visible = [...candidates].find((element) => element.checkVisibility())
    visible?.focus({ preventScroll: true })
    visible?.scrollIntoView({ block: "nearest", inline: "nearest" })
  })
}

/** Moves the focus to the undo a removal leaves behind, since the removed task had it. */
export const focusUndo = () => {
  requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-undo]")?.focus())
}

export type Editing = Task | "new" | null

const START_ITEMS = [
  { value: "none", label: "Not on the day yet" },
  ...Array.from({ length: (DAY_END - DAY_START) / SLOT }, (_, index) => {
    const start = DAY_START + index * SLOT
    return { value: String(start), label: clockTime(start) }
  }),
]

const TaskForm = ({
  planner,
  task,
  styles,
  mark,
  onClose,
  titleRef,
}: {
  readonly planner: Planner
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly task: Task | null
  readonly styles: Styles
  readonly mark: (category: CategoryId) => ReactNode
  readonly onClose: () => void
}) => {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "make")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [start, setStart] = useState(task?.start == null ? "none" : String(task.start))
  const [errors, setErrors] = useState<{ title?: string; start?: string }>({})
  const startRef = useRef<HTMLButtonElement>(null)
  const categoryLabel = useId()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const draft = {
      title: title.trim(),
      category,
      minutes: Math.max(SLOT, Math.round((minutes ?? SLOT) / SLOT) * SLOT),
      start: start === "none" ? null : Number(start),
    }
    const startError =
      draft.start === null
        ? null
        : whyNot(planner.state.tasks, task?.id ?? null, draft.start, draft.minutes)
    const found = {
      ...(draft.title === "" ? { title: "Give the task a name." } : {}),
      ...(startError === null ? {} : { start: startError }),
    }
    setErrors(found)
    if (found.title !== undefined) return titleRef.current?.focus()
    if (found.start !== undefined) return startRef.current?.focus()
    planner.dispatch(
      task === null ? { type: "add", draft } : { type: "update", id: task.id, draft },
    )
    return onClose()
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={errors.title !== undefined}>
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={60}
          placeholder="What needs doing?"
          required
        />
        <Field.Error className={styles.error} match={errors.title !== undefined}>
          {errors.title}
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <span className={styles.label} id={categoryLabel}>
          Category
        </span>
        <RadioGroup
          className={styles.radios}
          aria-labelledby={categoryLabel}
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map(({ id, name }) => (
            // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- Base UI's radio is the control.
            <label key={id} className={styles.radio}>
              <Radio.Root value={id} className={styles.radioDot}>
                <Radio.Indicator className={styles.radioIndicator} />
              </Radio.Root>
              {mark(id)}
              {name}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.fieldPair}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={setMinutes}
            min={SLOT}
            max={240}
            step={SLOT}
            largeStep={60}
          >
            <NumberField.Group className={styles.stepper}>
              <NumberField.Decrement className={styles.step} aria-label="15 minutes less">
                <IconMinus aria-hidden="true" size={16} />
              </NumberField.Decrement>
              <NumberField.Input className={styles.stepValue} />
              <NumberField.Increment className={styles.step} aria-label="15 minutes more">
                <IconPlus aria-hidden="true" size={16} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles.field} invalid={errors.start !== undefined}>
          <Select.Root
            items={START_ITEMS}
            value={start}
            onValueChange={(value) => setStart(value ?? "none")}
          >
            <Select.Label className={styles.label}>Starts at</Select.Label>
            <Select.Trigger ref={startRef} className={styles.select}>
              <Select.Value />
              <Select.Icon className={styles.selectIcon}>
                <IconChevronDown aria-hidden="true" size={16} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={`${styles.theme} ${styles.positioner}`}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={styles.options}>
                  <Select.List className={styles.optionList}>
                    {START_ITEMS.map((item) => (
                      <Select.Item key={item.value} value={item.value} className={styles.option}>
                        <Select.ItemText>{item.label}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck aria-hidden="true" size={14} />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={styles.error} match={errors.start !== undefined}>
            {errors.start}
          </Field.Error>
        </Field.Root>
      </div>

      <div className={styles.formActions}>
        <Dialog.Close className={styles.secondary}>Cancel</Dialog.Close>
        <Button type="submit" className={styles.primary}>
          {task === null ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

/** The dialog that adds a task or edits one. */
export const TaskDialog = ({
  planner,
  editing,
  onClose,
  styles,
  mark,
}: {
  readonly planner: Planner
  readonly editing: Editing
  readonly onClose: () => void
  readonly styles: Styles
  readonly mark: (category: CategoryId) => ReactNode
}) => {
  // The content stays as it was while the dialog closes.
  const [shown, setShown] = useState<Editing>(editing)
  if (editing !== null && editing !== shown) setShown(editing)
  const task = shown === "new" ? null : shown
  const titleRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={editing !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${styles.theme} ${styles.backdrop}`} />
        <Dialog.Popup className={`${styles.theme} ${styles.dialog}`} initialFocus={titleRef}>
          <div className={styles.dialogHead}>
            <Dialog.Title className={styles.dialogTitle}>
              {task === null ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <Dialog.Close className={styles.iconButton} aria-label="Close">
              <IconX aria-hidden="true" size={18} />
            </Dialog.Close>
          </div>
          <TaskForm
            planner={planner}
            task={task}
            styles={styles}
            mark={mark}
            onClose={onClose}
            titleRef={titleRef}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const KEY_STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -SLOT,
  ArrowUp: -SLOT,
  ArrowRight: SLOT,
  ArrowDown: SLOT,
  PageUp: -60,
  PageDown: 60,
}

/**
 * Places a task without dragging it: arrow keys or the two arrow buttons move the outlined slot,
 * and the slot's time and whether it is free are read out as it moves.
 */
export const PlacingBar = ({
  planner,
  styles,
}: {
  readonly planner: Planner
  readonly styles: Styles
}) => {
  const { placing, tasks } = planner.state
  const task = planner.placingTask
  const placeRef = useRef<HTMLButtonElement>(null)
  const taskId = task?.id
  useEffect(() => {
    if (taskId !== undefined) placeRef.current?.focus({ preventScroll: true })
  }, [taskId])
  if (placing === null || task === null) return null

  const { dispatch } = planner
  const reason = whyNot(tasks, task.id, placing.start, task.minutes)
  const cancel = () => {
    dispatch({ type: "cancelPlacing" })
    focusTask(task.id)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = KEY_STEPS[event.key]
    if (event.key === "Escape") cancel()
    else if (step === undefined) return
    else dispatch({ type: "nudge", minutes: step })
    event.preventDefault()
  }

  return (
    // The keys work wherever the focus is in the bar, on top of what its buttons do by themselves.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset className={styles.placing} aria-label={`Place ${task.title}`} onKeyDown={onKeyDown}>
      <output className={styles.placingText} data-blocked={reason !== null || undefined}>
        <strong>{spanOf(placing.start, task.minutes)}</strong> <span>{reason ?? task.title}</span>
      </output>
      <div className={styles.placingActions}>
        <Button
          className={styles.iconButton}
          aria-label="15 minutes earlier"
          onClick={() => dispatch({ type: "nudge", minutes: -SLOT })}
        >
          <IconChevronLeft aria-hidden="true" size={18} />
        </Button>
        <Button
          className={styles.iconButton}
          aria-label="15 minutes later"
          onClick={() => dispatch({ type: "nudge", minutes: SLOT })}
        >
          <IconChevronRight aria-hidden="true" size={18} />
        </Button>
        <Button className={styles.secondary} onClick={cancel}>
          Cancel
        </Button>
        <Button
          ref={placeRef}
          className={styles.primary}
          disabled={reason !== null}
          focusableWhenDisabled
          aria-keyshortcuts="ArrowLeft ArrowRight PageUp PageDown Escape"
          onClick={() => {
            dispatch({ type: "commitPlacing" })
            focusTask(task.id)
          }}
        >
          Place here
        </Button>
      </div>
    </fieldset>
  )
}

/** The strip that says what just happened, read out as it changes, with undo after a removal. */
export const NoticeStrip = ({
  planner,
  styles,
}: {
  readonly planner: Planner
  readonly styles: Styles
}) => {
  const { notice } = planner.state
  return (
    <output className={styles.noticeRegion}>
      {notice === null ? null : (
        <span key={notice.id} className={styles.notice} data-tone={notice.tone}>
          <span>{notice.text}</span>
          {notice.undo ? (
            <Button
              className={styles.undo}
              data-undo=""
              onClick={() => {
                planner.dispatch({ type: "undo" })
                const id = planner.state.undo?.selectedId
                if (id != null) focusTask(id)
              }}
            >
              Undo
            </Button>
          ) : null}
        </span>
      )}
    </output>
  )
}

/** How much of a task's plan has been focused, as a progress bar around a vision's own drawing. */
export const PlanProgress = ({
  task,
  className,
  children,
}: {
  readonly task: Task | null
  readonly className?: string | undefined
  readonly children: ReactNode
}) => (
  <Progress.Root
    className={className}
    value={task === null ? 0 : Math.min(task.minutes, Math.floor(task.focused / 60))}
    max={task?.minutes ?? 100}
    aria-label="Focused of the plan"
    getAriaValueText={() =>
      task === null
        ? "No task selected"
        : `${Math.floor(task.focused / 60)} of ${task.minutes} minutes`
    }
  >
    {children}
  </Progress.Root>
)

/** Lets the example day run sixty times as fast, so an hour of focus can be watched in a minute. */
export const FastClock = ({
  planner,
  styles,
}: {
  readonly planner: Planner
  readonly styles: Styles
}) => (
  // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- Base UI's switch is the control.
  <label className={styles.fastClock}>
    <Switch.Root
      className={styles.switch}
      checked={planner.state.speed === 60}
      onCheckedChange={(checked) => planner.dispatch({ type: "speed", speed: checked ? 60 : 1 })}
    >
      <Switch.Thumb className={styles.switchThumb} />
    </Switch.Root>
    Fast clock, a minute each second
  </label>
)
