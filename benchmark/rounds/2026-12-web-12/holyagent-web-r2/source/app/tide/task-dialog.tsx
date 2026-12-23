"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, type Draft, MAX_MINUTES, STEP, type Task } from "./data"
import { blockerOf, clock, freeStarts, length, span } from "./plan"
import type { Tide } from "./use-tide"

import "./controls.css"

/** Which task the dialog is for: a new one, or one that is edited. */
export const useEditor = () => {
  const [state, setState] = useState<{
    readonly open: boolean
    readonly task: Task | undefined
    readonly round: number
  }>({ open: false, task: undefined, round: 0 })
  const show = (task: Task | undefined) => setState({ open: true, task, round: state.round + 1 })
  return {
    ...state,
    add: () => show(undefined),
    edit: (task: Task) => show(task),
    close: () => setState({ ...state, open: false }),
  }
}

export type Editor = ReturnType<typeof useEditor>

interface LengthControl {
  readonly minutes: number
  readonly category: CategoryId
  readonly change: (minutes: number) => void
}

interface Look {
  /** The vision's class, which sets the custom properties and the finer rules. */
  readonly skin: string
  /** How the vision draws a category beside its name. */
  readonly mark: (category: CategoryId) => ReactNode
  /** The vision's own control for the length, instead of the stepper. */
  readonly lengthControl?: (control: LengthControl) => ReactNode
}

const WAITING = "waiting"

const Form = ({
  tide,
  editor,
  skin,
  mark,
  lengthControl,
  titleRef,
}: Look & {
  readonly tide: Tide
  readonly editor: Editor
  readonly titleRef: React.RefObject<HTMLInputElement | null>
}) => {
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "work")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [submitted, setSubmitted] = useState(false)
  const startRef = useRef<HTMLButtonElement | null>(null)

  const blocker = start === null ? undefined : blockerOf(tide.tasks, task?.id, start, minutes)
  const late = start !== null && start + minutes > 24 * 60
  const untitled = title.trim() === ""

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (untitled) return titleRef.current?.focus()
    if (blocker !== undefined || late) return startRef.current?.focus()
    const draft: Draft = { title: title.trim(), category, minutes, start }
    if (task === undefined) tide.add(draft)
    else tide.update(task.id, draft)
    editor.close()
  }

  // The rest of the day, and the time the task has now; an earlier time is set on the timeline.
  const starts = freeStarts(tide.tasks, task?.id, minutes).filter(
    (time) => time > tide.now - STEP || time === task?.start,
  )
  const label = (value: string | null) =>
    value === null || value === WAITING ? "Not yet, keep it waiting" : span(Number(value), minutes)

  return (
    <form onSubmit={submit} className="tf-form" noValidate>
      <Field.Root className="tf-field" invalid={submitted && untitled}>
        <Field.Label className="tf-label">Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className="tf-input"
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
          placeholder="What needs doing?"
        />
        <Field.Error className="tf-error" match={submitted && untitled}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className="tf-field">
        <span className="tf-label" id="tf-kind">
          Kind
        </span>
        <RadioGroup
          className="tf-kinds"
          aria-labelledby="tf-kind"
          value={category}
          onValueChange={(value) => setCategory(value as CategoryId)}
        >
          {CATEGORIES.map(({ id, name }) => (
            <label key={id} className="tf-kind" data-kind={id}>
              <Radio.Root value={id} className="tf-radio">
                <Radio.Indicator className="tf-dot" />
              </Radio.Root>
              {mark(id)}
              {name}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className="tf-pair">
        {lengthControl === undefined ? (
          <Field.Root className="tf-field">
            <Field.Label className="tf-label">Minutes</Field.Label>
            <NumberField.Root
              value={minutes}
              min={STEP}
              max={MAX_MINUTES}
              step={STEP}
              snapOnStep
              onValueChange={(value) => {
                if (value !== null) setMinutes(Math.max(STEP, Math.round(value / STEP) * STEP))
              }}
            >
              <NumberField.Group className="tf-number">
                <NumberField.Decrement className="tf-step" aria-label="15 minutes less">
                  <IconMinus aria-hidden="true" size={18} />
                </NumberField.Decrement>
                <NumberField.Input className="tf-count" />
                <NumberField.Increment className="tf-step" aria-label="15 minutes more">
                  <IconPlus aria-hidden="true" size={18} />
                </NumberField.Increment>
              </NumberField.Group>
            </NumberField.Root>
          </Field.Root>
        ) : (
          lengthControl({ minutes, category, change: setMinutes })
        )}

        <Field.Root className="tf-field" invalid={blocker !== undefined || late}>
          <Field.Label className="tf-label" nativeLabel={false} render={<div />}>
            Time
          </Field.Label>
          <Select.Root
            value={start === null ? WAITING : String(start)}
            onValueChange={(value) =>
              setStart(value === null || value === WAITING ? null : Number(value))
            }
          >
            <Select.Trigger ref={startRef} className="tf-select">
              <Select.Value>{label}</Select.Value>
              <Select.Icon className="tf-chevron">
                <IconChevronDown aria-hidden="true" size={16} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={`tf-positioner ${skin}`}
                sideOffset={4}
                alignItemWithTrigger={false}
              >
                <Select.Popup className="tf-options">
                  <Select.List>
                    {[WAITING, ...starts.map(String)].map((value) => (
                      <Select.Item key={value} value={value} className="tf-option">
                        <Select.ItemText>{label(value)}</Select.ItemText>
                        <Select.ItemIndicator className="tf-tick">
                          <IconCheck aria-hidden="true" size={16} />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className="tf-error" match={blocker !== undefined || late}>
            {late
              ? "It would run past midnight."
              : `${length(minutes)} from ${clock(start ?? 0)} runs into ${blocker?.title ?? ""}.`}
          </Field.Error>
        </Field.Root>
      </div>

      <div className="tf-actions">
        <Dialog.Close className="tf-cancel">Cancel</Dialog.Close>
        <Button type="submit" className="tf-submit">
          {task === undefined ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

/** The dialog to add or edit a task. Each vision dresses it with its own class. */
export const TaskDialog = ({
  tide,
  editor,
  ...look
}: Look & { readonly tide: Tide; readonly editor: Editor }) => {
  const titleRef = useRef<HTMLInputElement | null>(null)
  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => {
        if (!open) editor.close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`tf-backdrop ${look.skin}`} />
        <Dialog.Viewport className={`tf-viewport ${look.skin}`}>
          <Dialog.Popup className="tf-popup" initialFocus={titleRef}>
            <Dialog.Title className="tf-title">
              {editor.task === undefined ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <Form key={editor.round} tide={tide} editor={editor} titleRef={titleRef} {...look} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
