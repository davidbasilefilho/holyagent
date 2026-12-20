"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { IconCheck, IconMinus, IconPlus } from "@tabler/icons-react"
import { useId, useState, type FormEvent } from "react"

import { MAX_DURATION, QUARTER, type Task } from "../../../lib/tide/data"
import { clock24, durationShort } from "../../../lib/tide/format"
import { nunito } from "./fonts"
import { hueIndex, hueStyle, tileRun } from "./model"
import s from "./mosaic.module.css"
import { Tiles } from "./Tiles"

export interface TaskValues {
  readonly title: string
  readonly duration: number
  readonly start: number | null
}

interface TaskDialogProps {
  readonly open: boolean
  readonly task: Task | null
  /** A suggested start for a new block, shown when the tray box is unticked. */
  readonly suggestedStart: number
  readonly onOpenChange: (open: boolean) => void
  readonly onSubmit: (values: TaskValues) => void
}

/** Add a block, or change one: its name, its size in tiles and, if you like, its exact start. */
export function TaskDialog(props: TaskDialogProps) {
  return (
    <Dialog.Root open={props.open} onOpenChange={(open) => props.onOpenChange(open)}>
      <Dialog.Portal>
        <Dialog.Backdrop className={s.backdrop} />
        <Dialog.Popup className={`${nunito.variable} ${s.dialog}`}>
          <DialogForm
            key={props.task?.id ?? "new"}
            task={props.task}
            suggestedStart={props.suggestedStart}
            onSubmit={props.onSubmit}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return Number.isFinite(minutes) && minutes < 24 * 60 ? minutes : null
}

function DialogForm({
  task,
  suggestedStart,
  onSubmit,
}: {
  readonly task: Task | null
  readonly suggestedStart: number
  readonly onSubmit: (values: TaskValues) => void
}) {
  const lengthId = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [tiles, setTiles] = useState<number | null>(task ? task.duration / QUARTER : 2)
  const [inTray, setInTray] = useState(task ? task.start === null : true)
  const [time, setTime] = useState(clock24(task?.start ?? suggestedStart))
  const count = Math.min(MAX_DURATION / QUARTER, Math.max(1, Math.round(tiles ?? 1)))
  const parsed = parseClock(time)
  const timeInvalid = !inTray && parsed === null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim() || timeInvalid) return
    onSubmit({
      title: title.trim(),
      duration: count * QUARTER,
      start: inTray || parsed === null ? null : Math.round(parsed / QUARTER) * QUARTER,
    })
  }

  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <Dialog.Title className={s.dialogTitle}>{task ? "Change this block" : "New block"}</Dialog.Title>
      <Dialog.Description className={s.dialogText}>
        One tile is a quarter of an hour.
      </Dialog.Description>

      <Field.Root className={s.field}>
        <Field.Label className={s.label}>Name</Field.Label>
        <Field.Control
          className={s.input}
          value={title}
          onChange={(event) => setTitle(event.currentTarget.value)}
          required
          autoComplete="off"
          placeholder="Write the release notes"
        />
        {title.trim() ? null : <p className={s.fieldHint}>A block needs a name.</p>}
      </Field.Root>

      <div className={s.field}>
        <label className={s.label} htmlFor={lengthId}>
          Size in tiles
        </label>
        <div className={s.sizeRow}>
          <NumberField.Root
            id={lengthId}
            className={s.number}
            value={tiles}
            onValueChange={(value) => setTiles(value)}
            min={1}
            max={MAX_DURATION / QUARTER}
            step={1}
          >
            <NumberField.Group className={s.numberGroup}>
              <NumberField.Decrement className={s.numberStep} aria-label="One tile fewer">
                <IconMinus size={16} stroke={3} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={s.numberInput} />
              <NumberField.Increment className={s.numberStep} aria-label="One tile more">
                <IconPlus size={16} stroke={3} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
          <span className={s.sizeWords} aria-live="polite">
            {durationShort(count * QUARTER)}
          </span>
        </div>
        <div className={s.sizePreview}>
          <Tiles run={tileRun(count, 0)} hue={task ? hueIndex(task.id) : 4} size="s" columns={4} />
        </div>
      </div>

      <div className={s.field}>
        <Field.Root className={s.field}>
          <Field.Label className={s.check}>
            <Checkbox.Root
              className={s.checkbox}
              checked={inTray}
              onCheckedChange={(checked) => setInTray(checked)}
            >
              <Checkbox.Indicator className={s.checkboxMark}>
                <IconCheck size={14} stroke={3.5} aria-hidden="true" />
              </Checkbox.Indicator>
            </Checkbox.Root>
            Keep it in the tray
          </Field.Label>
        </Field.Root>
        <Field.Root className={s.field} disabled={inTray} invalid={timeInvalid}>
          <Field.Label className={s.label}>Starts at</Field.Label>
          <Field.Control
            className={s.input}
            type="time"
            step={QUARTER * 60}
            value={time}
            onChange={(event) => setTime(event.currentTarget.value)}
          />
          <p className={s.fieldHint}>
            {timeInvalid
              ? "Enter a time such as 14:30."
              : "Rounded to the nearest quarter-hour. If the spot is taken, the block goes to the nearest gap."}
          </p>
        </Field.Root>
      </div>

      <div className={s.dialogActions}>
        <Dialog.Close className={s.button}>Cancel</Dialog.Close>
        <button
          type="submit"
          className={s.button}
          data-tone="ink"
          style={hueStyle(task ? hueIndex(task.id) : 4)}
          disabled={!title.trim() || timeInvalid}
        >
          {task ? "Save changes" : "Add block"}
        </button>
      </div>
    </form>
  )
}
