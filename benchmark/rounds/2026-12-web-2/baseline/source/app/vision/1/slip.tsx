"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { IconCheck, IconX } from "@tabler/icons-react"
import { GeistSerif } from "geist/font/serif"
import { type FormEvent, useState } from "react"

import { type TagId, type Task, formatClock, formatDuration, useTide } from "../../../lib/tide"
import styles from "./broadsheet.module.css"
import { InkSelect, TAG_OPTIONS, durationOptions } from "./fields"

/** The edit dialog, styled as a correction slip pinned over the page. */
export function Slip({
  taskId,
  seq,
  open,
  onOpenChange,
}: {
  readonly taskId: string | null
  readonly seq: number
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const tide = useTide()
  const task = taskId ? tide.getTask(taskId) : undefined

  return (
    <Dialog.Root open={open && !!task} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup
          className={`${styles.slip} ${GeistSerif.variable}`}
          finalFocus={() =>
            (taskId && document.querySelector<HTMLElement>(`[data-edit-id="${CSS.escape(taskId)}"]`)) ||
            document.getElementById("bs-day-title")
          }
        >
          {task ? (
            <SlipForm key={`${task.id}-${seq}`} task={task} onDone={() => onOpenChange(false)} />
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const toTimeValue = (minute: number) => formatClock(minute, "24h")

function SlipForm({ task, onDone }: { readonly task: Task; readonly onDone: () => void }) {
  const tide = useTide()
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes)
  const [tag, setTag] = useState<TagId>(task.tag)
  const [duration, setDuration] = useState(String(task.durationMin))
  const [scheduled, setScheduled] = useState(task.startMin !== null)
  const [time, setTime] = useState(toTimeValue(task.startMin ?? 9 * 60))
  const [done, setDone] = useState(task.done)
  const [error, setError] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) {
      setError(true)
      return
    }
    const [hh, mm] = time.split(":").map(Number)
    const startMin = scheduled ? (hh ?? 9) * 60 + (mm ?? 0) : null
    tide.updateTask(task.id, {
      title,
      notes: notes.trim(),
      tag,
      durationMin: Number(duration),
    })
    if (startMin === null) {
      if (task.startMin !== null) tide.unscheduleTask(task.id)
    } else if (startMin !== task.startMin) {
      tide.scheduleTask(task.id, startMin)
    }
    if (done !== task.done) tide.toggleDone(task.id)
    tide.announce(`Correction printed: ${title.trim()}.`)
    onDone()
  }

  return (
    <>
      <div className={styles.slipHead}>
        <span className={styles.kicker}>Correction slip</span>
        <Dialog.Close className={styles.iconButton} aria-label="Close without saving">
          <IconX size={14} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <Dialog.Title className={styles.slipTitle}>Amend this story</Dialog.Title>
      <Dialog.Description className={styles.slipDeck}>
        Changes run in the next edition — that is, as soon as you save.
      </Dialog.Description>

      <form className={styles.slipForm} onSubmit={submit} noValidate>
        <div className={styles.field}>
          <label htmlFor="bs-slip-title" className={styles.fieldLabel}>
            Headline
          </label>
          <input
            id="bs-slip-title"
            className={`${styles.input} ${styles.inputHeadline}`}
            value={title}
            autoComplete="off"
            aria-invalid={error || undefined}
            aria-describedby={error ? "bs-slip-error" : undefined}
            onChange={(event) => {
              setTitle(event.target.value)
              if (error) setError(false)
            }}
          />
          <p id="bs-slip-error" className={styles.fieldError} hidden={!error}>
            A story needs a headline.
          </p>
        </div>
        <div className={styles.field}>
          <label htmlFor="bs-slip-notes" className={styles.fieldLabel}>
            Notes
          </label>
          <textarea
            id="bs-slip-notes"
            className={`${styles.input} ${styles.textarea}`}
            value={notes}
            rows={3}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
        <div className={styles.slipRow}>
          <InkSelect label="Desk" value={tag} options={TAG_OPTIONS} onChange={setTag} />
          <InkSelect
            label="Length"
            value={duration}
            options={durationOptions(task.durationMin)}
            onChange={setDuration}
          />
        </div>
        <div className={styles.slipRow}>
          <div className={styles.checkLabel}>
            <Checkbox.Root
              id="bs-slip-scheduled"
              nativeButton
              render={<button type="button" aria-labelledby="bs-slip-scheduled-label" />}
              className={styles.check}
              checked={scheduled}
              onCheckedChange={setScheduled}
            >
              <Checkbox.Indicator className={styles.checkMark}>
                <IconCheck size={13} stroke={2.5} aria-hidden="true" />
              </Checkbox.Indicator>
            </Checkbox.Root>
            <label id="bs-slip-scheduled-label" htmlFor="bs-slip-scheduled">On today’s timeline</label>
          </div>
          <div className={styles.field}>
            <label htmlFor="bs-slip-time" className={styles.fieldLabel}>
              Runs at
            </label>
            <input
              id="bs-slip-time"
              type="time"
              step={300}
              min="06:00"
              max="23:55"
              className={styles.input}
              value={time}
              disabled={!scheduled}
              onChange={(event) => {
                if (event.target.value) setTime(event.target.value)
              }}
            />
          </div>
        </div>
        <div className={styles.checkLabel}>
          <Checkbox.Root
            id="bs-slip-done"
            nativeButton
            render={<button type="button" aria-labelledby="bs-slip-done-label" />}
            className={styles.check}
            checked={done}
            onCheckedChange={setDone}
          >
            <Checkbox.Indicator className={styles.checkMark}>
              <IconCheck size={13} stroke={2.5} aria-hidden="true" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          <label id="bs-slip-done-label" htmlFor="bs-slip-done">Filed — this story is done</label>
        </div>
        <p className={styles.meta}>
          {formatDuration(task.focusedMs / 60_000)} of focus banked on this story so far.
        </p>

        <div className={styles.slipActions}>
          <AlertDialog.Root open={confirming} onOpenChange={setConfirming}>
            <AlertDialog.Trigger className={`${styles.pressButton} ${styles.pressDanger}`}>
              Spike story
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Backdrop className={styles.backdrop} />
              <AlertDialog.Popup className={`${styles.slip} ${styles.spike} ${GeistSerif.variable}`}>
                <AlertDialog.Title className={styles.slipTitle}>Spike this story?</AlertDialog.Title>
                <AlertDialog.Description className={styles.slipDeck}>
                  “{task.title}” will be pulled from today’s paper, with its focus time. This cannot be
                  undone.
                </AlertDialog.Description>
                <div className={styles.slipActions}>
                  <AlertDialog.Close className={`${styles.pressButton} ${styles.pressQuiet}`}>
                    Keep it
                  </AlertDialog.Close>
                  <button
                    type="button"
                    className={`${styles.pressButton} ${styles.pressDanger}`}
                    onClick={() => {
                      setConfirming(false)
                      tide.removeTask(task.id)
                      tide.announce(`“${task.title}” spiked.`)
                      onDone()
                    }}
                  >
                    Spike it
                  </button>
                </div>
              </AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
          <span className={styles.slipSpacer} />
          <Dialog.Close className={`${styles.pressButton} ${styles.pressQuiet}`}>Cancel</Dialog.Close>
          <button type="submit" className={styles.pressButton}>
            Print correction
          </button>
        </div>
      </form>
    </>
  )
}
