"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconSelector, IconX } from "@tabler/icons-react"
import { type FormEvent, useId, useRef, useState } from "react"

import {
  DURATION_CHOICES,
  formatClock,
  formatDuration,
  type TagId,
  TAGS,
  type Task,
} from "../../../lib/tide"
import { useQuest } from "./context"
import { KindGlyph } from "./glyphs"
import s from "./quest.module.css"

export function QuestDialog({
  open,
  taskId,
  formKey,
  onClose,
  onPlaced,
}: {
  readonly open: boolean
  readonly taskId: string | null
  readonly formKey: number
  readonly onClose: () => void
  readonly onPlaced: (id: string) => void
}) {
  const { state, portalRef } = useQuest()
  const task = taskId === null ? undefined : state.tasks.find((item) => item.id === taskId)
  const editing = taskId !== null

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal container={portalRef}>
        <Dialog.Backdrop className={s.backdrop} />
        <Dialog.Popup className={s.dialog}>
          <div className={s.dialogHead}>
            <Dialog.Title className={s.dialogTitle}>{editing ? "Edit quest" : "New quest"}</Dialog.Title>
            <Dialog.Close className={s.dialogClose} aria-label="Close">
              <IconX aria-hidden="true" size={20} stroke={3} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={s.dialogDescription}>
            Every planned minute is worth one XP when you complete it.
          </Dialog.Description>
          <QuestForm key={formKey} task={task} onDone={onClose} onPlaced={onPlaced} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const toMinute = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function QuestForm({
  task,
  onDone,
  onPlaced,
}: {
  readonly task: Task | undefined
  readonly onDone: () => void
  readonly onPlaced: (id: string) => void
}) {
  const { actions, announce, portalRef } = useQuest()
  const kindLabelId = useId()
  const titleRef = useRef<HTMLInputElement>(null)

  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState<number>(task?.duration ?? 30)
  const [start, setStart] = useState(task?.start == null ? "" : formatClock(task.start))
  const [error, setError] = useState<string | null>(null)

  const durations = DURATION_CHOICES.includes(duration) ? DURATION_CHOICES : [...DURATION_CHOICES, duration].toSorted((a, b) => a - b)
  const items = durations.map((minutes) => ({ value: minutes, label: formatDuration(minutes) }))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) {
      const message = "Give the quest a name."
      setError(message)
      announce(message)
      titleRef.current?.focus()
      return
    }
    const startMin = toMinute(start)
    const draft = { title, notes, tag, duration, start: startMin }
    if (task) {
      actions.update(task.id, draft)
      if (startMin !== null && startMin !== task.start) onPlaced(task.id)
      announce(`Saved ${title.trim()}.`)
    } else {
      const id = actions.add(draft)
      if (startMin !== null) onPlaced(id)
      announce(`Added ${title.trim()}${startMin === null ? " to the board" : ` at ${formatClock(startMin)}`}.`)
    }
    onDone()
  }

  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <Field.Root className={s.field} invalid={error !== null}>
        <Field.Label className={s.label}>Quest name</Field.Label>
        <Field.Control
          ref={titleRef}
          className={s.input}
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            if (error && value.trim()) setError(null)
          }}
          placeholder="Write the launch brief"
          autoComplete="off"
          required
        />
        <Field.Error className={s.error} match={error !== null} role="alert">
          {error}
        </Field.Error>
      </Field.Root>

      <div className={s.field}>
        <span id={kindLabelId} className={s.label}>
          Kind
        </span>
        <RadioGroup
          className={s.kinds}
          aria-labelledby={kindLabelId}
          value={tag}
          onValueChange={(value) => setTag(value as TagId)}
        >
          {TAGS.map((item) => (
            <label key={item.id} className={s.kind} data-kind={item.id}>
              <Radio.Root className={s.radio} value={item.id}>
                <Radio.Indicator className={s.radioDot} />
              </Radio.Root>
              <KindGlyph tag={item.id} size={16} />
              {item.label}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={s.fieldRow}>
        <div className={s.field}>
          <Select.Root
            items={items}
            value={duration}
            onValueChange={(value) => {
              if (typeof value === "number") setDuration(value)
            }}
          >
            <Select.Label className={s.label}>Duration</Select.Label>
            <Select.Trigger className={s.select}>
              <Select.Value className={s.selectValue} />
              <span className={s.selectXp}>{duration} XP</span>
              <Select.Icon className={s.selectIcon}>
                <IconSelector aria-hidden="true" size={18} stroke={2.5} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal container={portalRef}>
              <Select.Positioner className={s.selectPositioner} sideOffset={6} alignItemWithTrigger={false}>
                <Select.Popup className={s.selectPopup}>
                  <Select.List>
                    {items.map((item) => (
                      <Select.Item key={item.value} value={item.value} className={s.selectItem}>
                        <Select.ItemIndicator className={s.selectCheck}>
                          <IconCheck aria-hidden="true" size={16} stroke={3} />
                        </Select.ItemIndicator>
                        <Select.ItemText>{item.label}</Select.ItemText>
                        <span className={s.selectItemXp}>{item.value} XP</span>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>

        <Field.Root className={s.field}>
          <Field.Label className={s.label}>Start time</Field.Label>
          <Field.Control
            className={s.input}
            type="time"
            step={900}
            value={start}
            onValueChange={(value) => setStart(value)}
          />
          <Field.Description className={s.hint}>Leave empty to keep it on the board.</Field.Description>
        </Field.Root>
      </div>

      <Field.Root className={s.field}>
        <Field.Label className={s.label}>Notes</Field.Label>
        <Field.Control
          className={`${s.input} ${s.textarea}`}
          render={<textarea rows={3} />}
          value={notes}
          onValueChange={(value) => setNotes(value)}
          placeholder="What does done look like?"
        />
      </Field.Root>

      <div className={s.formActions}>
        <Dialog.Close className={s.btn}>Cancel</Dialog.Close>
        <button type="submit" className={`${s.btn} ${s.btnSun}`}>
          {task ? "Save quest" : "Add quest"}
        </button>
      </div>
    </form>
  )
}
