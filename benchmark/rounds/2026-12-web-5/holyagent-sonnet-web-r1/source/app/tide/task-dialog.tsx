"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type ReactNode, type SyntheticEvent, useRef, useState } from "react"

import {
  CATEGORIES,
  type CategoryId,
  clockText,
  freeStarts,
  MAX_MINUTES,
  nearestStart,
  SLOT,
  snap,
  type Task,
} from "./model"
import type { Tide } from "./use-tide"

/** What the dialog is open for: a new task, or a change to one. */
export type Editing = { readonly mode: "add" } | { readonly mode: "edit"; readonly id: number }

/** The class names a vision gives the dialog; every vision draws its own. */
export type DialogStyles = Readonly<Record<string, string>>

const isCategory = (value: unknown): value is CategoryId =>
  CATEGORIES.some((category) => category.id === value)

const WAITING = "waiting"

interface FormProps {
  readonly tide: Tide
  readonly task: Task | undefined
  readonly styles: DialogStyles
  readonly theme: string
  readonly waitingLabel: string
  readonly marker: (category: CategoryId) => ReactNode
  readonly onClose: () => void
}

const TaskForm = ({ tide, task, styles, theme, waitingLabel, marker, onClose }: FormProps) => {
  const [title, setTitle] = useState(task?.title ?? "")
  const [missing, setMissing] = useState(false)
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const input = useRef<HTMLInputElement>(null)

  const starts = freeStarts(tide.tasks, task?.id ?? null, minutes)
  const changeMinutes = (value: number | null) => {
    const next = Math.min(MAX_MINUTES, Math.max(SLOT, snap(value ?? minutes)))
    setMinutes(next)
    if (start !== null) setStart(nearestStart(tide.tasks, task?.id ?? null, next, start))
  }

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    const name = title.trim()
    if (name === "") {
      setMissing(true)
      input.current?.focus()
      return
    }
    const draft = { title: name, category, minutes, start }
    if (task === undefined) tide.add(draft)
    else tide.edit(task.id, draft)
    onClose()
  }

  return (
    <form className={styles["dlgForm"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["dlgField"]} invalid={missing}>
        <Field.Label className={styles["dlgLabel"]}>Title</Field.Label>
        <Field.Control
          ref={input}
          className={styles["dlgInput"]}
          value={title}
          maxLength={80}
          autoComplete="off"
          onValueChange={(value) => {
            setTitle(value)
            if (value.trim() !== "") setMissing(false)
          }}
        />
        <Field.Error className={styles["dlgError"]} match={missing}>
          Give the task a title to save it.
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={styles["dlgField"]}
        render={
          <RadioGroup
            value={category}
            onValueChange={(value) => {
              if (isCategory(value)) setCategory(value)
            }}
          />
        }
      >
        <Fieldset.Legend className={styles["dlgLabel"]}>Category</Fieldset.Legend>
        <div className={styles["dlgRadios"]}>
          {CATEGORIES.map(({ id, name }) => (
            <Field.Root key={id} className={styles["dlgRadioItem"]}>
              <Field.Label className={styles["dlgRadioLabel"]}>
                <Radio.Root value={id} className={styles["dlgRadio"]}>
                  <Radio.Indicator className={styles["dlgRadioDot"]} />
                </Radio.Root>
                {marker(id)}
                {name}
              </Field.Label>
            </Field.Root>
          ))}
        </div>
      </Fieldset.Root>

      <div className={styles["dlgRow"]}>
        <Field.Root className={styles["dlgField"]}>
          <Field.Label className={styles["dlgLabel"]}>Length in minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            min={SLOT}
            max={MAX_MINUTES}
            step={SLOT}
            snapOnStep
            onValueCommitted={changeMinutes}
            onValueChange={(value, details) => {
              if (details.reason === "increment-press" || details.reason === "decrement-press")
                changeMinutes(value)
            }}
          >
            <NumberField.Group className={styles["dlgStepper"]}>
              <NumberField.Decrement className={styles["dlgStep"]} aria-label="15 minutes shorter">
                <IconMinus size={16} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles["dlgNumber"]} />
              <NumberField.Increment className={styles["dlgStep"]} aria-label="15 minutes longer">
                <IconPlus size={16} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles["dlgField"]}>
          <Field.Label className={styles["dlgLabel"]} nativeLabel={false} render={<div />}>
            Starts
          </Field.Label>
          <Select.Root
            value={start === null ? WAITING : String(start)}
            onValueChange={(value) =>
              setStart(value === WAITING || value === null ? null : Number(value))
            }
          >
            <Select.Trigger className={styles["dlgSelect"]}>
              <Select.Value>
                {(value: string) => (value === WAITING ? waitingLabel : clockText(Number(value)))}
              </Select.Value>
              <Select.Icon className={styles["dlgSelectIcon"]}>
                <IconChevronDown size={16} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={styles["dlgSelectPositioner"]}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={`${theme} ${styles["dlgSelectPopup"]}`}>
                  <Select.List className={styles["dlgSelectList"]}>
                    {[WAITING, ...starts.map(String)].map((value) => (
                      <Select.Item key={value} value={value} className={styles["dlgOption"]}>
                        <Select.ItemText>
                          {value === WAITING ? waitingLabel : clockText(Number(value))}
                        </Select.ItemText>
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
        </Field.Root>
      </div>

      <div className={styles["dlgActions"]}>
        <Dialog.Close className={styles["dlgSecondary"]}>Cancel</Dialog.Close>
        <button type="submit" className={styles["dlgPrimary"]}>
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

interface TaskDialogProps extends Omit<FormProps, "task" | "onClose"> {
  readonly editing: Editing | null
  readonly onClose: () => void
}

/**
 * The form to add or change a task. It holds the fields and their rules; a vision passes its class
 * names, its `theme` class (the dialog renders outside the vision's root) and its category marker.
 */
export const TaskDialog = ({ editing, onClose, ...form }: TaskDialogProps) => {
  const { tide, styles, theme } = form
  // The last thing edited stays in the dialog while it closes.
  const [shown, setShown] = useState<Editing | null>(editing)
  if (editing !== null && editing !== shown) setShown(editing)
  const task =
    shown?.mode === "edit" ? tide.tasks.find((other) => other.id === shown.id) : undefined

  return (
    <Dialog.Root
      open={editing !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles["dlgBackdrop"]} />
        <Dialog.Popup className={`${theme} ${styles["dlgPopup"]}`}>
          <Dialog.Title className={styles["dlgTitle"]}>
            {shown?.mode === "edit" ? "Edit task" : "New task"}
          </Dialog.Title>
          <TaskForm {...form} task={task} onClose={onClose} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
