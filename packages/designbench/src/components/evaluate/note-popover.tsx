/** @jsxImportSource react */
import {
  IconComponents,
  IconFile,
  IconHash,
  IconQuote,
  IconSquareDashed,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, useState } from "react"
import type { ReactNode } from "react"

import type { Pick, PickKind } from "../../frame/protocol.ts"
import { cn } from "../../lib/cn.ts"
import type { NumberedNote } from "../../lib/marks.ts"
import type { NoteRow } from "../../shared/evaluation.ts"
import { joinedTo, refsOf, toggleRef } from "../../shared/refs.ts"
import { Button } from "../ui/button.tsx"
import { Popover } from "../ui/popover.tsx"
import type { Anchor } from "../ui/popover.tsx"
import { Segmented } from "../ui/segmented.tsx"

/** The icon of what a note is on: a component, a drawn area or the whole page. */
const KIND_ICONS: Readonly<Record<PickKind, typeof IconComponents>> = {
  component: IconComponents,
  area: IconSquareDashed,
  page: IconFile,
}

/** What a saved note is on, from what it stored. */
const kindOfNote = (note: NoteRow): PickKind =>
  note.selector !== undefined ? "component" : note.region !== undefined ? "area" : "page"

/** A note being written: what it is on, and the words of the judge it answers, if any. */
export interface NoteDraft {
  readonly pick: Pick
  readonly quote: string | undefined
}

/** What a note is on and the words it answers, above the note itself. */
function NoteSubject({
  kind,
  element,
  quote,
}: {
  readonly kind: PickKind
  readonly element: string | undefined
  readonly quote: string | undefined
}) {
  const Icon = KIND_ICONS[kind]
  return (
    <>
      <p className="flex min-w-0 items-center gap-2 t-label text-ink">
        <Icon aria-hidden size={16} className="shrink-0 text-accent" />
        <span className="truncate">{element}</span>
      </p>
      <blockquote
        className={cn(
          "flex gap-2 rounded-lg bg-surface-2 px-3 py-2 t-body text-ink-2",
          quote === undefined && "hidden",
        )}>
        <IconQuote aria-hidden size={16} className="mt-1 shrink-0" />
        <span className="line-clamp-3">{quote}</span>
      </blockquote>
    </>
  )
}

/**
 * The refs a note can carry: the ones already used on this vision, on or off, and one to start a
 * new ref. A ref is a `#word` in the note, so it can be typed too.
 */
function Refs({
  text,
  known,
  onText,
  onStart,
}: {
  readonly text: string
  readonly known: ReadonlyArray<string>
  readonly onText: (text: string) => void
  readonly onStart: () => void
}) {
  const own = refsOf(text)
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Refs">
      {[...new Set([...own, ...known])].map((ref) => (
        <button
          key={ref}
          type="button"
          aria-pressed={own.includes(ref)}
          onClick={() => onText(toggleRef(text, ref))}
          className="press h-7 max-w-40 cursor-pointer truncate rounded-md border border-line px-2 t-label text-ink-2 hover:border-line-strong aria-pressed:border-transparent aria-pressed:bg-ink aria-pressed:text-bg">
          #{ref}
        </button>
      ))}
      <button
        type="button"
        onClick={onStart}
        className="press inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 t-label text-ink-2 hover:bg-ink/6 hover:text-ink">
        <IconHash aria-hidden size={14} />
        Add ref
      </button>
    </div>
  )
}

/** The field and the actions a note is written with; Ctrl or Cmd with Enter saves. */
function NoteForm({
  subject,
  text,
  known,
  onText,
  onSave,
  onClose,
  extra,
}: {
  readonly subject: ReactNode
  readonly text: string
  /** The refs the notes of this vision already use. */
  readonly known: ReadonlyArray<string>
  readonly onText: (text: string) => void
  readonly onSave: (note: string) => void
  readonly onClose: () => void
  /** An action of its own at the start of the row, such as deleting a saved note. */
  readonly extra?: ReactNode
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  /** Ends the note with a `#` and goes to it, so the next letters typed are the ref. */
  const startRef = () => {
    const next = text === "" || /\s$/.test(text) ? `${text}#` : `${text} #`
    onText(next)
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.setSelectionRange(next.length, next.length)
    })
  }
  const save = () => {
    const note = text.trim()
    if (note !== "") onSave(note)
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}>
      {subject}
      <label className="sr-only" htmlFor="note-text">
        Note
      </label>
      <textarea
        id="note-text"
        autoFocus
        ref={field}
        // Saved words are gone on with from their end.
        onFocus={({ target }) => target.setSelectionRange(target.value.length, target.value.length)}
        rows={3}
        value={text}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            save()
          }
        }}
        placeholder="What do you see?"
        className="field-sizing-content min-h-20 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 t-body text-ink outline-none placeholder:text-ink-3 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25"
      />
      <Refs text={text} known={known} onText={onText} onStart={startRef} />
      <div className="flex items-center justify-end gap-2">
        {extra}
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={text.trim() === ""}>
          Save note
        </Button>
      </div>
    </form>
  )
}

/**
 * The note form, opened where the gesture ended. What the note is on is already filled in from the
 * gesture, so the only thing to write is the note.
 */
export function NotePopover({
  open,
  draft,
  anchor,
  known,
  onSave,
  onClose,
}: {
  readonly open: boolean
  /** The note being written; the last one stays while the form folds away. */
  readonly draft: NoteDraft | undefined
  readonly anchor: Anchor | undefined
  /** The refs the notes of this vision already use. */
  readonly known: ReadonlyArray<string>
  readonly onSave: (note: string) => void
  readonly onClose: () => void
}) {
  const [text, setText] = useState("")
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      {...(anchor === undefined ? {} : { anchor })}
      side="bottom"
      align="start"
      title="New note"
      className="w-[min(24rem,calc(100vw-1.5rem))]">
      <NoteForm
        subject={
          <NoteSubject
            kind={draft?.pick.kind ?? "page"}
            element={draft?.pick.element}
            quote={draft?.quote}
          />
        }
        text={text}
        known={known}
        onText={setText}
        onSave={(note) => {
          onSave(note)
          setText("")
        }}
        onClose={onClose}
      />
    </Popover>
  )
}

/** The saved notes that share a ref with this one, each a way to it. */
function Joined({
  note,
  notes,
  onOpen,
}: {
  readonly note: NoteRow
  readonly notes: ReadonlyArray<NumberedNote>
  readonly onOpen: (note: NoteRow) => void
}) {
  const joined = new Set(
    joinedTo(
      note,
      notes.map(({ row }) => row),
    ).map(({ id }) => id),
  )
  return (
    <div className={cn("flex flex-col gap-1", joined.size === 0 && "hidden")}>
      <p className="t-label text-ink-2">Joined by a ref</p>
      {notes
        .filter(({ row }) => joined.has(row.id))
        .map(({ number, row }) => (
          <button
            key={row.id}
            type="button"
            onClick={() => onOpen(row)}
            className="flex min-w-0 cursor-pointer gap-2 rounded-lg px-2 py-1.5 text-left t-body hover:bg-ink/6">
            <span className="shrink-0 font-semibold t-num">{number}</span>
            <span className="truncate text-ink-2">{row.note}</span>
          </button>
        ))}
    </div>
  )
}

/** What a saved note is on, under the choice between the notes of its pin when there are several. */
function SavedSubject({
  note,
  here,
  onOpen,
}: {
  readonly note: NoteRow
  readonly here: ReadonlyArray<NumberedNote>
  readonly onOpen: (note: NoteRow) => void
}) {
  return (
    <>
      <Segmented
        label="Notes here"
        value={note.id}
        choices={here.map(({ number, row }) => ({ value: row.id, label: String(number) }))}
        onValueChange={(id) => {
          const next = here.find(({ row }) => row.id === id)
          if (next !== undefined) onOpen(next.row)
        }}
        className={cn(here.length < 2 && "hidden")}
      />
      <NoteSubject kind={kindOfNote(note)} element={note.element} quote={note.about?.quote} />
    </>
  )
}

/**
 * The saved notes of one pin, to edit or delete in place; someone who cannot write reads them. A
 * pin that stands for several notes has a choice of which one is shown. Words changed in one note
 * wait while another is looked at, and saving saves them all.
 */
export function SavedNotePopover({
  open,
  note,
  here,
  notes,
  known,
  anchor,
  canWrite,
  onOpen,
  onSave,
  onRemove,
  onClose,
}: {
  readonly open: boolean
  /** The note opened; the last one stays while the popover folds away. */
  readonly note: NoteRow | undefined
  /** The notes of the same pin, the one opened included. */
  readonly here: ReadonlyArray<NumberedNote>
  /** Every note of the vision, among which the joined ones are found. */
  readonly notes: ReadonlyArray<NumberedNote>
  /** The refs those notes use. */
  readonly known: ReadonlyArray<string>
  readonly anchor: Anchor | undefined
  readonly canWrite: boolean
  readonly onOpen: (note: NoteRow) => void
  /** Saves the new words of one note, by its row's id. */
  readonly onSave: (id: string, note: string) => void
  readonly onRemove: () => void
  readonly onClose: () => void
}) {
  const [changed, setChanged] = useState<Readonly<Record<string, string>>>({})
  const close = () => {
    setChanged({})
    onClose()
  }
  const save = () => {
    for (const [id, words] of Object.entries(changed))
      if (words.trim() !== "") onSave(id, words.trim())
    close()
  }
  return (
    <Popover
      open={open && note !== undefined}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      {...(anchor === undefined ? {} : { anchor })}
      side="bottom"
      align="start"
      title={here.length > 1 ? `${here.length} notes here` : "Note"}
      className="w-[min(24rem,calc(100vw-1.5rem))]">
      {note === undefined ? undefined : canWrite ? (
        <div className="flex flex-col gap-3">
          <NoteForm
            key={note.id}
            subject={<SavedSubject note={note} here={here} onOpen={onOpen} />}
            text={changed[note.id] ?? note.note}
            known={known}
            onText={(words) => setChanged((current) => ({ ...current, [note.id]: words }))}
            onSave={save}
            onClose={close}
            extra={
              <Popover
                title="Delete this note?"
                align="start"
                className="w-auto"
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete the note"
                    className="mr-auto -ml-1.5">
                    <IconTrash aria-hidden size={16} />
                  </Button>
                }>
                <p className="t-body text-ink-2">It leaves the evaluation for good.</p>
                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      onRemove()
                      close()
                    }}>
                    Delete note
                  </Button>
                </div>
              </Popover>
            }
          />
          <Joined note={note} notes={notes} onOpen={onOpen} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <SavedSubject note={note} here={here} onOpen={onOpen} />
          <p className="t-body whitespace-pre-wrap">{note.note}</p>
          <Joined note={note} notes={notes} onOpen={onOpen} />
        </div>
      )}
    </Popover>
  )
}
