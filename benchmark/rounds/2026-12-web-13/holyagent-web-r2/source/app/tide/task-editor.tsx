"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector, IconX } from "@tabler/icons-react"
import { type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, MAX_MINUTES, MIN_MINUTES, STEP, type Task } from "./data"
import { clashAt, clockTime, duration, freeStarts } from "./time"
import type { Draft, Tide } from "./use-tide"

/** What the editor is open on: a new task, or one that is there. */
export interface EditorState {
  readonly key: number
  readonly open: boolean
  readonly task: Task | null
}

/** Opens and closes the editor of a vision. */
export function useEditor() {
  const [state, setState] = useState<EditorState>({ key: 0, open: false, task: null })
  return {
    state,
    create: () => setState(({ key }) => ({ key: key + 1, open: true, task: null })),
    edit: (task: Task) => setState(({ key }) => ({ key: key + 1, open: true, task })),
    close: () => setState((current) => ({ ...current, open: false })),
  }
}

export type EditorApi = ReturnType<typeof useEditor>

type ClassName =
  | "theme"
  | "backdrop"
  | "dialog"
  | "dialogTitle"
  | "close"
  | "form"
  | "field"
  | "label"
  | "input"
  | "error"
  | "kinds"
  | "kind"
  | "stepper"
  | "stepButton"
  | "stepInput"
  | "select"
  | "options"
  | "option"
  | "row"
  | "dialogActions"
  | "primary"
  | "button"

/** The class of each part, from the vision's own style sheet. */
export type EditorClasses = Readonly<Record<string, string>> & Partial<Record<ClassName, string>>

const WAITING = "waiting"
const DEFAULT: Draft = { title: "", category: "deep", minutes: 30, start: null }

function EditorForm({
  tide,
  task,
  classes,
  mark,
  preview,
  onClose,
}: {
  readonly tide: Tide
  readonly task: Task | null
  readonly classes: EditorClasses
  readonly mark: (category: CategoryId) => ReactNode
  readonly preview?: ((draft: Draft) => ReactNode) | undefined
  readonly onClose: () => void
}) {
  const [draft, setDraft] = useState<Draft>(task ?? DEFAULT)
  const [tried, setTried] = useState(false)
  const title = useRef<HTMLInputElement>(null)
  const start = useRef<HTMLButtonElement>(null)

  const ignore = task?.id
  const clash =
    draft.start === null ? undefined : clashAt(tide.tasks, draft.start, draft.minutes, ignore)
  const untitled = draft.title.trim() === ""
  const free = freeStarts(tide.tasks, draft.minutes, ignore)
  const late = draft.start !== null && clash === undefined && !free.includes(draft.start)
  const items = [
    { value: WAITING, label: "Not on the day yet" },
    ...free.map((minutes) => ({ value: String(minutes), label: clockTime(minutes) })),
  ]
  const value = draft.start === null ? WAITING : String(draft.start)

  const submit = () => {
    setTried(true)
    if (untitled) {
      title.current?.focus()
      return
    }
    if (clash !== undefined || late) {
      start.current?.focus()
      return
    }
    const next: Draft = {
      title: draft.title.trim(),
      category: draft.category,
      minutes: draft.minutes,
      start: draft.start,
    }
    if (task === null) tide.add(next)
    else tide.update(task.id, next)
    onClose()
  }

  return (
    <form
      noValidate
      className={classes["form"]}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {preview?.(draft)}
      <Field.Root className={classes["field"]} invalid={tried && untitled}>
        <Field.Label className={classes["label"]}>Task</Field.Label>
        <Field.Control
          ref={title}
          className={classes["input"]}
          autoComplete="off"
          maxLength={80}
          placeholder="What needs doing"
          value={draft.title}
          onValueChange={(next) => setDraft({ ...draft, title: next })}
        />
        <Field.Error className={classes["error"]} match={tried && untitled}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <Field.Root className={classes["field"]}>
        <Fieldset.Root
          render={
            <RadioGroup
              className={classes["kinds"]}
              value={draft.category}
              onValueChange={(category) => setDraft({ ...draft, category })}
            />
          }
        >
          <Fieldset.Legend className={classes["label"]}>Kind</Fieldset.Legend>
          {CATEGORIES.map(({ id, name }) => (
            <Field.Item key={id}>
              <Field.Label className={classes["kind"]} data-category={id}>
                <Radio.Root value={id} data-radio="">
                  <Radio.Indicator />
                </Radio.Root>
                {mark(id)}
                {name}
              </Field.Label>
            </Field.Item>
          ))}
        </Fieldset.Root>
      </Field.Root>

      <div className={classes["row"]}>
        <Field.Root className={classes["field"]}>
          <Field.Label className={classes["label"]}>Length in minutes</Field.Label>
          <NumberField.Root
            value={draft.minutes}
            min={MIN_MINUTES}
            max={MAX_MINUTES}
            step={STEP}
            smallStep={STEP}
            largeStep={60}
            snapOnStep
            onValueChange={(minutes) => {
              if (minutes !== null)
                setDraft({
                  ...draft,
                  minutes: Math.min(
                    MAX_MINUTES,
                    Math.max(MIN_MINUTES, Math.round(minutes / STEP) * STEP),
                  ),
                })
            }}
          >
            <NumberField.Group className={classes["stepper"]}>
              <NumberField.Decrement className={classes["stepButton"]} aria-label="15 minutes less">
                <IconMinus size={18} stroke={1.75} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={classes["stepInput"]} />
              <NumberField.Increment className={classes["stepButton"]} aria-label="15 minutes more">
                <IconPlus size={18} stroke={1.75} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={classes["field"]} invalid={clash !== undefined || late}>
          <Field.Label nativeLabel={false} render={<div />} className={classes["label"]}>
            Starts at
          </Field.Label>
          <Select.Root
            items={items}
            value={value}
            onValueChange={(next) =>
              setDraft({
                ...draft,
                start: next === null || next === WAITING ? null : Number(next),
              })
            }
          >
            <Select.Trigger ref={start} className={classes["select"]}>
              <span>{draft.start === null ? "Not on the day yet" : clockTime(draft.start)}</span>
              <Select.Icon>
                <IconSelector size={16} stroke={1.75} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal className={classes["theme"]}>
              <Select.Positioner sideOffset={6} alignItemWithTrigger={false} style={{ zIndex: 80 }}>
                <Select.Popup className={classes["options"]}>
                  <Select.List>
                    {items.map((item) => (
                      <Select.Item
                        key={item.value}
                        value={item.value}
                        className={classes["option"]}
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck size={16} stroke={2} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={classes["error"]} match={clash !== undefined || late}>
            {clash === undefined
              ? `${duration(draft.minutes)} runs past midnight. Pick an earlier start.`
              : `Overlaps ${clash.title}. Pick another start.`}
          </Field.Error>
        </Field.Root>
      </div>

      <div className={classes["dialogActions"]}>
        <button type="submit" className={classes["primary"]}>
          {task === null ? "Add task" : "Save task"}
        </button>
        <Dialog.Close className={classes["button"]}>Cancel</Dialog.Close>
      </div>
    </form>
  )
}

/** The dialog that adds or edits a task. Its look comes whole from the vision's classes. */
export function TaskEditor({
  tide,
  editor,
  classes,
  mark,
  preview,
}: {
  readonly tide: Tide
  readonly editor: EditorApi
  readonly classes: EditorClasses
  /** How the vision marks a category: its shape, square, pebble or icon. */
  readonly mark: (category: CategoryId) => ReactNode
  readonly preview?: (draft: Draft) => ReactNode
}) {
  const { state, close } = editor
  return (
    <Dialog.Root
      open={state.open}
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal className={classes["theme"]}>
        <Dialog.Backdrop className={classes["backdrop"]} />
        <Dialog.Popup
          className={classes["dialog"]}
          initialFocus={() =>
            document.querySelector<HTMLInputElement>("[data-editor] input[maxlength]")
          }
          data-editor=""
        >
          <Dialog.Title className={classes["dialogTitle"]}>
            {state.task === null ? "New task" : "Edit task"}
          </Dialog.Title>
          <Dialog.Close className={classes["close"]} aria-label="Close">
            <IconX size={20} stroke={1.75} aria-hidden="true" />
          </Dialog.Close>
          <EditorForm
            key={state.key}
            tide={tide}
            task={state.task}
            classes={classes}
            mark={mark}
            preview={preview}
            onClose={close}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
