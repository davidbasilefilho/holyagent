"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, type Task } from "./data"
import { cx, type Skin } from "./shell"
import { focusOn, type Tide } from "./store"
import { clashOf, clock, DAY_END, DAY_LENGTH, DAY_START, span, STEP } from "./time"

import base from "./tide.module.css"

/** The dialog's own state: which task it edits, or none when it adds one. */
export const useTaskDialog = () => {
  const [state, setState] = useState<{ open: boolean; count: number; task: Task | undefined }>({
    open: false,
    count: 0,
    task: undefined,
  })
  const show = (task?: Task) =>
    setState((current) => ({ open: true, count: current.count + 1, task }))
  return {
    ...state,
    add: () => show(),
    edit: (task: Task) => show(task),
    close: () => setState((current) => ({ ...current, open: false })),
  }
}

const STARTS = Array.from({ length: DAY_LENGTH / STEP }, (_, index) => DAY_START + index * STEP)

interface Props {
  readonly tide: Tide
  readonly dialog: ReturnType<typeof useTaskDialog>
  readonly skin: Skin
  /** What a vision draws for a category, beside its name. */
  readonly mark: (category: CategoryId) => ReactNode
}

/** Adds a task or edits one. Each vision gives it its own look through its skin. */
export function TaskDialog(props: Props) {
  const { dialog, skin, tide } = props
  const titleRef = useRef<HTMLInputElement>(null)
  const closing = useRef<string | null>(null)
  return (
    <Dialog.Root
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open) dialog.close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(skin["theme"], base["backdrop"], skin["backdrop"])} />
        <Dialog.Popup
          className={cx(skin["theme"], base["dialog"], skin["dialog"])}
          initialFocus={titleRef}
          finalFocus={() => {
            const id = closing.current
            closing.current = null
            if (id === null) return true
            focusOn(`task-${id}`, "add-task")
            return false
          }}
        >
          <Dialog.Title className={cx(base["dialogTitle"], skin["dialogTitle"])}>
            {dialog.task === undefined ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <TaskForm
            key={dialog.count}
            {...props}
            titleRef={titleRef}
            onSave={(draft) => {
              if (dialog.task === undefined) closing.current = tide.add(draft)
              else tide.update(dialog.task.id, draft)
              dialog.close()
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  tide,
  dialog,
  skin,
  mark,
  titleRef,
  onSave,
}: Props & {
  readonly titleRef: React.RefObject<HTMLInputElement | null>
  readonly onSave: (draft: Pick<Task, "title" | "category" | "minutes" | "start">) => void
}) {
  const { task } = dialog
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const startRef = useRef<HTMLButtonElement>(null)

  const nameless = title.trim() === ""
  const clash = start === null ? undefined : clashOf(tide.tasks, start, minutes, task?.id)
  const late = start !== null && start + minutes > DAY_END
  const badStart = clash !== undefined || late

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (nameless) titleRef.current?.focus()
    else if (badStart) startRef.current?.focus()
    else onSave({ title: title.trim(), category, minutes, start })
  }

  const label = cx(base["label"], skin["label"])
  const input = cx(base["input"], skin["input"])
  const button = cx(base["button"], skin["button"])
  return (
    <form className={base["form"]} onSubmit={submit} noValidate>
      <Field.Root className={base["field"]} invalid={tried && nameless}>
        <Field.Label className={label}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={input}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
          required
        />
        <Field.Error match={tried && nameless} className={base["error"]}>
          Give the task a name
        </Field.Error>
      </Field.Root>

      <div className={base["field"]}>
        <span id="category-label" className={label}>
          Category
        </span>
        <RadioGroup
          aria-labelledby="category-label"
          className={base["options"]}
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map(({ id, label: name }) => (
            <label key={id} className={cx(base["option"], skin["option"])}>
              <Radio.Root value={id} className={base["radio"]}>
                <Radio.Indicator className={base["radioDot"]} />
              </Radio.Root>
              {mark(id)}
              {name}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={base["row"]}>
        <Field.Root className={base["field"]}>
          <Field.Label className={label}>Length in minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            min={STEP}
            max={240}
            step={STEP}
            largeStep={60}
            onValueChange={(value) => {
              if (value !== null) setMinutes(value)
            }}
            onValueCommitted={(value) =>
              setMinutes(Math.max(STEP, Math.round((value ?? minutes) / STEP) * STEP))
            }
          >
            <NumberField.Group className={cx(base["number"], skin["number"])}>
              <NumberField.Decrement className={base["step"]} aria-label="15 minutes less">
                <IconMinus size={18} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={base["numberInput"]} />
              <NumberField.Increment className={base["step"]} aria-label="15 minutes more">
                <IconPlus size={18} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={base["field"]} invalid={tried && badStart}>
          <Select.Root
            value={start}
            onValueChange={setStart}
            items={[
              { value: null, label: "Not scheduled" },
              ...STARTS.map((value) => ({ value, label: clock(value) })),
            ]}
          >
            <Select.Label className={label}>Starts at</Select.Label>
            <Select.Trigger ref={startRef} className={cx(input, base["select"])}>
              <Select.Value />
              <Select.Icon className={base["selectIcon"]}>
                <IconSelector size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={base["over"]}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={cx(skin["theme"], base["menu"], skin["menu"])}>
                  <Select.List className={base["menuList"]}>
                    <Select.Item value={null} className={cx(base["menuItem"], skin["menuItem"])}>
                      <Select.ItemText>Not scheduled</Select.ItemText>
                      <Select.ItemIndicator>
                        <IconCheck size={16} aria-hidden="true" />
                      </Select.ItemIndicator>
                    </Select.Item>
                    {STARTS.filter(
                      (value) =>
                        value === start ||
                        (value + minutes <= DAY_END &&
                          clashOf(tide.tasks, value, minutes, task?.id) === undefined),
                    ).map((value) => (
                      <Select.Item
                        key={value}
                        value={value}
                        className={cx(base["menuItem"], skin["menuItem"])}
                      >
                        <Select.ItemText>{clock(value)}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck size={16} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error match={tried && badStart} className={base["error"]}>
            {clash === undefined
              ? "That runs past midnight"
              : `Overlaps ${clash.title}, ${span(clash.start ?? 0, clash.minutes)}`}
          </Field.Error>
        </Field.Root>
      </div>

      <div className={cx(base["dialogActions"], skin["dialogActions"])}>
        <Dialog.Close className={cx(button, skin["secondary"])}>Cancel</Dialog.Close>
        <button type="submit" className={cx(button, base["primary"], skin["primary"])}>
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}
