"use client"

import { IconPlus } from "@tabler/icons-react"
import { type FormEvent, useState } from "react"

import { type TagId, useTide } from "../../../lib/tide"
import styles from "./broadsheet.module.css"
import { InkSelect, TAG_OPTIONS, durationOptions } from "./fields"

/** The form at the foot of the index that files a new, unscheduled story. */
export function AddStory() {
  const tide = useTide()
  const [title, setTitle] = useState("")
  const [duration, setDuration] = useState("30")
  const [tag, setTag] = useState<TagId>("deep")
  const [error, setError] = useState(false)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setError(true)
      tide.announce("Give the story a headline first.")
      return
    }
    tide.addTask({ title: trimmed, durationMin: Number(duration), tag })
    tide.announce(`Filed “${trimmed}” to the index.`)
    setTitle("")
    setError(false)
  }

  return (
    <form className={styles.addForm} onSubmit={submit} aria-labelledby="bs-add-title" noValidate>
      <h3 id="bs-add-title" className={styles.addTitle}>
        File a story
      </h3>
      <div className={styles.field}>
        <label htmlFor="bs-add-input" className={styles.fieldLabel}>
          Headline
        </label>
        <input
          id="bs-add-input"
          className={styles.input}
          value={title}
          placeholder="e.g. Draft the launch note"
          autoComplete="off"
          aria-invalid={error || undefined}
          aria-describedby={error ? "bs-add-error" : undefined}
          onChange={(event) => {
            setTitle(event.target.value)
            if (error) setError(false)
          }}
        />
        <p id="bs-add-error" className={styles.fieldError} hidden={!error}>
          A story needs a headline.
        </p>
      </div>
      <div className={styles.addRow}>
        <InkSelect label="Length" value={duration} options={durationOptions()} onChange={setDuration} compact />
        <InkSelect label="Desk" value={tag} options={TAG_OPTIONS} onChange={setTag} compact />
      </div>
      <button type="submit" className={styles.pressButton}>
        <IconPlus size={14} stroke={2} aria-hidden="true" />
        File to the index
      </button>
    </form>
  )
}
