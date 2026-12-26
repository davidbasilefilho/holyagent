/** @jsxImportSource react */
import { IconCopy, IconLock, IconMessagePlus, IconPointer } from "@tabler/icons-react"
import { useState } from "react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import type { JudgeNoteRow, JudgeScoreRow } from "../../shared/data.ts"
import { scoreToStars } from "../../shared/evaluation.ts"
import type { Reply } from "../../shared/evaluation.ts"
import { Menu } from "../ui/menu.tsx"
import { pointAnchor } from "../ui/popover.tsx"
import type { Anchor } from "../ui/popover.tsx"
import { StarRow, starWords } from "./stars.tsx"

/** A passage of the judge's words that was selected, with what it answers and where it sits. */
export interface Passage {
  readonly about: Reply
  /** The element a reply is on when it is not pointed at the design: the judge's own, or the page. */
  readonly element: string
  readonly anchor: Anchor
}

/** Where a selection inside one element sits on screen, with its text; none when empty or outside. */
const selectionIn = (container: HTMLElement): { text: string; rect: DOMRect } | undefined => {
  const selection = window.getSelection()
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return undefined
  const range = selection.getRangeAt(0)
  if (!container.contains(range.commonAncestorContainer)) return undefined
  const text = selection.toString().replaceAll(/\s+/g, " ").trim()
  return text === "" ? undefined : { text, rect: range.getBoundingClientRect() }
}

/** Text of the judge's that opens a short menu of what to do with a selected passage. */
function Selectable({
  children,
  onSelect,
  className,
}: {
  readonly children: ReactNode
  readonly onSelect: (text: string, rect: DOMRect) => void
  readonly className?: string
}) {
  const check = (container: HTMLElement) => {
    const found = selectionIn(container)
    if (found !== undefined) onSelect(found.text, found.rect)
  }
  return (
    <p
      onPointerUp={(event) => {
        const container = event.currentTarget
        // The selection is final only after the browser has handled the release.
        window.requestAnimationFrame(() => check(container))
      }}
      onKeyUp={(event) => {
        if (event.shiftKey) check(event.currentTarget)
      }}
      className={cn("cursor-text t-body select-text selection:bg-accent/25", className)}>
      {children}
    </p>
  )
}

/**
 * The judge's line on a group, or on one criterion of it for a round judged before groups, with its
 * heading.
 */
export interface JudgedLine {
  readonly line: JudgeScoreRow
  readonly label: string
}

/** One ranked point of the judge's, with the heading of the group or criterion it is about. */
export interface JudgedPoint {
  readonly point: JudgeNoteRow
  readonly label: string
}

/**
 * What the round's judge said about this group in this vision: its score, or each criterion's for a
 * round judged before groups, in stars like the evaluator's, its line of evidence and the ranked
 * points. All of it stays hidden until the evaluator has scored the group (`revealed`), so the
 * judge cannot anchor the score. Selecting any of its words opens a menu to answer that passage
 * with a note or to copy it.
 */
export function Critique({
  lines,
  points,
  revealed,
  canWrite,
  answerAt,
  onReply,
  onPoint,
}: {
  readonly lines: ReadonlyArray<JudgedLine>
  readonly points: ReadonlyArray<JudgedPoint>
  /** Whether the evaluator has scored this group, which shows the judge's stars and words. */
  readonly revealed: boolean
  readonly canWrite: boolean
  /** The menu entry that answers at a place of what is shown, worded for the type. */
  readonly answerAt: string
  /** Opens a note answering the passage, on the judge's element or the whole page. */
  readonly onReply: (passage: Passage) => void
  /** Answers the passage with a note placed by the next gesture on the design. */
  readonly onPoint: (passage: Passage) => void
}) {
  // The last passage stays after the menu closes, so the menu folds back to where it opened.
  const [menu, setMenu] = useState<Passage | null>(null)
  const [open, setOpen] = useState(false)
  const quoted = menu?.about.quote ?? ""
  const empty = lines.length === 0 && points.length === 0

  const choose =
    (about: Omit<Reply, "quote">, element: string) => (text: string, rect: DOMRect) => {
      setOpen(true)
      setMenu({
        about: { ...about, quote: text },
        element,
        anchor: pointAnchor(rect.left + rect.width / 2, rect.bottom),
      })
    }

  return (
    <section aria-labelledby="judge-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id="judge-title" className="t-label">
          Judge
        </h3>
        <p
          className={cn(
            "flex items-center gap-1.5 t-label font-normal",
            (revealed || empty) && "hidden",
          )}>
          <IconLock aria-hidden size={16} className="shrink-0 text-ink-3" />
          Opens once you score this group
        </p>
        <p className={cn("t-label font-normal", !empty && "hidden")}>
          The judge wrote nothing here
        </p>
      </div>
      <ul className={cn("flex flex-col gap-3", (!revealed || lines.length === 0) && "hidden")}>
        {lines.map(({ line, label }) => (
          <li key={line.id} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <span className="t-label">{label}</span>
              <span className="inline-flex items-center gap-2">
                <StarRow value={scoreToStars(line.score)} size={14} />
                <span className="t-label font-normal t-num">
                  {starWords(scoreToStars(line.score))}
                </span>
              </span>
            </div>
            <Selectable
              onSelect={choose(
                { evaluator: line.evaluator, criterion: line.criterion },
                "Whole page",
              )}>
              {line.note}
            </Selectable>
          </li>
        ))}
      </ul>
      <ol className={cn("flex flex-col gap-2", (!revealed || points.length === 0) && "hidden")}>
        {points.map(({ point, label }) => (
          <li
            key={point.id}
            className="flex flex-col gap-0.5 rounded-lg bg-ink/[0.035] px-3 py-2.5">
            <span className="t-label text-ink">
              {point.element} <span className="font-normal text-ink-3">{label}</span>
            </span>
            <Selectable
              className="text-ink-2"
              onSelect={choose(
                { evaluator: point.evaluator, noteId: point.noteId },
                point.element,
              )}>
              {point.note}
            </Selectable>
          </li>
        ))}
      </ol>
      <p className={cn("t-label font-normal text-ink-3", (!revealed || empty) && "hidden")}>
        Select any of these words to answer them
      </p>
      <Menu
        label={`Options for "${quoted}"`}
        open={open}
        onOpenChange={setOpen}
        {...(menu === null ? {} : { anchor: menu.anchor })}
        actions={[
          {
            label: "Answer with a note",
            icon: <IconMessagePlus size={18} />,
            disabled: !canWrite,
            onSelect: () => {
              if (menu !== null) onReply(menu)
            },
          },
          {
            label: answerAt,
            icon: <IconPointer size={18} />,
            disabled: !canWrite,
            onSelect: () => {
              if (menu !== null) onPoint(menu)
            },
          },
          {
            label: "Copy",
            icon: <IconCopy size={18} />,
            onSelect: () => void navigator.clipboard.writeText(quoted),
          },
        ]}
      />
    </section>
  )
}
