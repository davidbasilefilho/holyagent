/** @jsxImportSource react */
import { IconChevronLeft, IconChevronRight, IconTrash } from "@tabler/icons-react"
import { useHotkeys } from "@tanstack/react-hotkeys"
import { Activity, useRef } from "react"

import { useEvaluator } from "../../db/evaluate.ts"
import type { Target } from "../../db/evaluate.ts"
import { useBenchmark, useHuman, useSession } from "../../db/hooks.ts"
import { criterionLabel, criterionOf } from "../../lib/rubric.ts"
import { CONDITION_LABELS, CONDITIONS, VISIONS, WIDTHS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import { scoreKey, scoreToStars } from "../../shared/evaluation.ts"
import type { NoteRow, Region, Reply } from "../../shared/evaluation.ts"
import { CRITERIA, CRITERION_IDS, SCALE_ANCHORS } from "../../shared/rubric.ts"
import { Button } from "../ui/button.tsx"
import { Collapsible } from "../ui/collapsible.tsx"
import { Popover } from "../ui/popover.tsx"
import { Segmented } from "../ui/segmented.tsx"
import { Select } from "../ui/select.tsx"
import { AnimatedSize } from "../ui/size.tsx"
import { Hint } from "../ui/tooltip.tsx"
import { CapturePane } from "./capture-pane.tsx"
import type { Mark } from "./capture-pane.tsx"
import { NoteComposer } from "./note-composer.tsx"
import type { NoteDraft, PatternCount } from "./note-composer.tsx"
import { ProgressSheet } from "./progress-sheet.tsx"
import { Stars } from "./stars.tsx"

/** What the URL says the workbench is on. */
export interface Place {
  readonly condition: Condition
  readonly vision: number
  readonly criterion: string
}

/** The pieces of the capture and the note that live only while the maintainer is writing. */
export interface Draft {
  readonly width: number
  readonly region: Region | undefined
  readonly about: Reply | undefined
}

const regionLabel = (region: Region, width: number): string =>
  `${region.width} by ${region.height} px at ${region.x}, ${region.y} on the ${width} px capture`

/** One saved note of the maintainer, with the way to delete it behind a confirmation. */
function SavedNote({
  note,
  index,
  disabled,
  onRemove,
}: {
  readonly note: NoteRow
  readonly index: number
  readonly disabled: boolean
  readonly onRemove: () => void
}) {
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <h4 className="min-w-0 text-sm font-semibold">
          <span className="mr-2 text-holyagent">{index + 1}</span>
          {note.element}
        </h4>
        <Popover
          title="Delete this note?"
          trigger={
            <Button
              variant="ghost"
              size="icon"
              className="-m-2 shrink-0"
              disabled={disabled}
              aria-label={`Delete the note on ${note.element}`}>
              <IconTrash aria-hidden size={18} />
            </Button>
          }>
          <p>It is removed from the evaluation and cannot be brought back.</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={onRemove}>
            Delete note
          </Button>
        </Popover>
      </div>
      <p className="text-sm">{note.note}</p>
      <p className="text-xs text-ink-2">
        {note.region === undefined || note.widths === undefined
          ? "Whole vision"
          : regionLabel(note.region, note.widths[0] ?? 0)}
        {note.pattern === undefined ? "" : `, pattern ${note.pattern}`}
      </p>
    </li>
  )
}

/**
 * The evaluator's workbench for one vision of one run: one criterion at a time, up to five stars
 * for it, the judge's words about it to answer, the capture to select an element on, and the notes
 * already written. Every write shows at once and is rolled back if the server refuses it.
 */
export function Workbench({
  round,
  place,
  draft,
  onPlace,
  onDraft,
}: {
  readonly round: string
  readonly place: Place
  readonly draft: Draft
  readonly onPlace: (next: Partial<Place>) => void
  readonly onDraft: (next: Partial<Draft>) => void
}) {
  const session = useSession()
  const data = useBenchmark()
  const human = useHuman()
  const evaluator = useEvaluator()
  const lineRef = useRef<HTMLParagraphElement | null>(null)

  const run = data.runs.find((row) => row.round === round && row.condition === place.condition)
  const index = Math.max(
    0,
    CRITERION_IDS.indexOf(place.criterion as (typeof CRITERION_IDS)[number]),
  )
  const criterion = CRITERIA[index]
  const who = session.user?.login?.toLowerCase() ?? session.allowedLogin.toLowerCase()
  const canWrite = session.canEvaluate && run !== undefined
  const target: Target | undefined =
    run === undefined
      ? undefined
      : {
          evaluator: who,
          round,
          condition: place.condition,
          runId: run.runId,
          vision: place.vision,
          criterion: criterion?.id ?? "",
        }

  const scoreId = scoreKey(who, round, place.condition, place.vision, criterion?.id ?? "")
  const given = human.scores.find((row) => row.id === scoreId)
  const stars = given === undefined ? null : scoreToStars(given.score)
  const judgeLine = data.judgeScores.find(
    (row) =>
      row.round === round &&
      row.condition === place.condition &&
      row.vision === place.vision &&
      row.criterion === criterion?.id,
  )
  const judgePoints = data.judgeNotes.filter(
    (row) =>
      row.round === round &&
      row.condition === place.condition &&
      row.vision === place.vision &&
      row.criterion === criterion?.id,
  )
  const mine = human.notes.filter(
    (row) =>
      row.round === round && row.condition === place.condition && row.vision === place.vision,
  )
  const here = mine.filter((row) => row.criterion === criterion?.id)
  const file = run?.captures.find(
    (capture) => capture.vision === place.vision && capture.width === draft.width,
  )
  const marks: Array<Mark> = mine.flatMap((row, position) =>
    row.region !== undefined && row.widths?.[0] === draft.width
      ? [{ id: row.id, label: String(position + 1), region: row.region }]
      : [],
  )
  const counts = new Map<string, number>()
  for (const row of [
    ...human.notes.filter((note) => note.round === round),
    ...data.judgeNotes.filter((note) => note.round === round),
  ]) {
    if (row.pattern !== undefined && row.pattern !== null)
      counts.set(row.pattern, (counts.get(row.pattern) ?? 0) + 1)
  }
  const patterns: Array<PatternCount> = [...counts]
    .map(([pattern, count]) => ({ pattern, count }))
    .toSorted((a, b) => b.count - a.count)

  const step = (by: number) =>
    onPlace({
      criterion:
        CRITERION_IDS[(index + by + CRITERION_IDS.length) % CRITERION_IDS.length] ??
        place.criterion,
    })
  useHotkeys([
    { hotkey: "N", callback: () => step(1) },
    { hotkey: "P", callback: () => step(-1) },
    ...(["0", "1", "2", "3", "4", "5"] as const).map((key) => ({
      hotkey: key,
      callback: () => {
        if (target !== undefined && canWrite) evaluator.setStars(target, Number(key))
      },
    })),
  ])

  const quoteSelection = () => {
    const selection = window.getSelection()
    const text = selection?.toString().trim() ?? ""
    const anchor = selection?.anchorNode ?? null
    const inside = anchor !== null && lineRef.current?.contains(anchor) === true
    onDraft({
      about: {
        evaluator: judgeLine?.evaluator ?? "",
        criterion: criterion?.id ?? "",
        ...(inside && text !== "" ? { quote: text } : {}),
      },
    })
  }

  const submit = (values: NoteDraft) => {
    if (target === undefined) return
    const noteId = `n${Date.now().toString(36)}`
    const region = draft.region
    evaluator.addNote(target, noteId, {
      element: values.element,
      note: values.note,
      ...(region === undefined ? {} : { region, widths: [draft.width] }),
      ...(values.selector === "" ? {} : { selector: values.selector }),
      ...(values.pattern === "" ? {} : { pattern: values.pattern }),
      ...(draft.about === undefined ? {} : { about: draft.about }),
    })
    onDraft({ region: undefined, about: undefined })
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Capture width"
            value={String(draft.width)}
            onValueChange={(value) => onDraft({ width: Number(value), region: undefined })}
            choices={WIDTHS.map((width) => ({ value: String(width), label: `${width} px` }))}
          />
          <p className="text-sm text-ink-2">Regions are kept in pixels of this capture.</p>
        </div>
        <Activity mode={file === undefined ? "visible" : "hidden"}>
          <p className="rounded-xl border border-dashed border-line p-8 text-center text-ink-2">
            This run has no capture of vision {place.vision} at {draft.width} px, so there is
            nothing to select on. The criterion can still be scored.
          </p>
        </Activity>
        <Activity mode={file === undefined ? "hidden" : "visible"}>
          <CapturePane
            key={file?.url}
            url={file?.url}
            alt={`Vision ${place.vision} of the ${place.condition} run at ${draft.width} px`}
            region={draft.region}
            marks={marks}
            disabled={!canWrite}
            onRegion={(region) => onDraft({ region })}
          />
        </Activity>
      </div>

      <div className="order-1 flex min-w-0 flex-col gap-6 lg:order-2">
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Condition"
            value={place.condition}
            onValueChange={(value) =>
              onPlace({
                condition: CONDITIONS.find((candidate) => candidate === value) ?? place.condition,
              })
            }
            choices={CONDITIONS.map((condition) => ({
              value: condition,
              label: CONDITION_LABELS[condition],
            }))}
          />
          <Select
            label="Vision"
            value={String(place.vision)}
            onValueChange={(value) => onPlace({ vision: Number(value) })}
            choices={VISIONS.map((vision) => ({
              value: String(vision),
              label: `Vision ${vision}`,
            }))}
          />
        </div>

        <section aria-labelledby="criterion-title" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-ink-2">
              Criterion {index + 1} of {CRITERION_IDS.length}
            </p>
            <div className="flex gap-1">
              <Hint label="Previous criterion, P">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Previous criterion"
                  onClick={() => step(-1)}>
                  <IconChevronLeft aria-hidden size={20} />
                </Button>
              </Hint>
              <Hint label="Next criterion, N">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Next criterion"
                  onClick={() => step(1)}>
                  <IconChevronRight aria-hidden size={20} />
                </Button>
              </Hint>
            </div>
          </div>
          <AnimatedSize>
            <div className="flex flex-col gap-3">
              <h2 id="criterion-title" className="text-xl font-semibold tracking-tight">
                {criterionLabel(criterion?.id ?? "")}
              </h2>
              <dl className="flex flex-col gap-2 text-sm">
                {([0, 500, 1000] as const).map((anchor) => (
                  <div key={anchor} className="grid grid-cols-[3rem_1fr] gap-3">
                    <dt className="font-semibold tabular-nums">{anchor}</dt>
                    <dd className="text-ink-2">
                      {criterionOf(criterion?.id ?? "")?.anchors[anchor] ?? SCALE_ANCHORS[anchor]}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </AnimatedSize>

          <div className="flex flex-col gap-2">
            <Stars
              label={`Stars for ${criterionLabel(criterion?.id ?? "")}`}
              value={stars}
              disabled={!canWrite}
              onValueChange={(next) => target !== undefined && evaluator.setStars(target, next)}
            />
            <p role="status" className="min-h-5 text-sm text-ink-2">
              {evaluator.pending > 0
                ? "Saving"
                : stars === null
                  ? "Not scored yet. Keys 0 to 5 set the stars, N and P change the criterion."
                  : `${stars} of 5 stars, stored as ${given?.score} of 1000.`}
            </p>
            <Activity mode={session.canEvaluate ? "hidden" : "visible"}>
              <p className="rounded-lg bg-surface-2 p-3 text-sm">
                {session.configured
                  ? `Scoring and notes are for ${session.allowedLogin}. Sign in with GitHub above to evaluate; reading the judge's report needs no sign-in.`
                  : "GitHub sign-in is not set up on this deployment, so scoring is off. Reading the judge's report works."}
              </p>
            </Activity>
            <Activity mode={stars === null || !session.canEvaluate ? "hidden" : "visible"}>
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => evaluator.clearStars(scoreId)}>
                Clear this score
              </Button>
            </Activity>
          </div>
        </section>

        <section aria-labelledby="judge-title" className="flex flex-col gap-3">
          <h3 id="judge-title" className="text-base font-semibold">
            What the judge said
          </h3>
          <Activity mode={judgeLine === undefined ? "visible" : "hidden"}>
            <p className="text-sm text-ink-2">
              The judge left no line on this criterion for this vision.
            </p>
          </Activity>
          <Activity mode={judgeLine === undefined ? "hidden" : "visible"}>
            <p className="text-sm">
              <span className="font-semibold tabular-nums">{judgeLine?.score}</span> of 1000.{" "}
              <span ref={lineRef} className="text-ink-2 select-text">
                {judgeLine?.note}
              </span>
            </p>
            <Button size="sm" className="self-start" disabled={!canWrite} onClick={quoteSelection}>
              Reply to the selected words
            </Button>
          </Activity>
          <ul className="flex flex-col gap-2">
            {judgePoints.map((point) => (
              <li
                key={point.id}
                className="flex flex-col gap-1 rounded-lg border border-line p-3 text-sm">
                <p className="font-medium">{point.element}</p>
                <p className="text-ink-2">{point.note}</p>
                <Button
                  size="sm"
                  variant="ghost"
                  className="self-start"
                  disabled={!canWrite}
                  onClick={() =>
                    onDraft({ about: { evaluator: point.evaluator, noteId: point.noteId } })
                  }>
                  Reply to this point
                </Button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="notes-title" className="flex flex-col gap-4">
          <h3 id="notes-title" className="text-base font-semibold">
            Your notes on this criterion
          </h3>
          <Activity mode={here.length === 0 ? "visible" : "hidden"}>
            <p className="text-sm text-ink-2">
              None yet. Select a region on the capture and write what you see.
            </p>
          </Activity>
          <ol className="flex flex-col gap-3">
            {here.map((note) => (
              <SavedNote
                key={note.id}
                note={note}
                index={mine.indexOf(note)}
                disabled={!canWrite}
                onRemove={() => evaluator.removeNote(note.id)}
              />
            ))}
          </ol>
          <Collapsible
            label="Write a note"
            className="rounded-xl border border-line bg-surface px-4">
            <div className="pb-4">
              <NoteComposer
                disabled={!canWrite}
                about={draft.about}
                onClearAbout={() => onDraft({ about: undefined })}
                hint={
                  judgePoints.find((point) => point.noteId === draft.about?.noteId)?.element ?? ""
                }
                patterns={patterns}
                onSubmit={submit}
              />
            </div>
          </Collapsible>
        </section>

        <ProgressSheet
          round={round}
          condition={place.condition}
          onGo={(vision, criterionId) => onPlace({ vision, criterion: criterionId })}
        />
      </div>
    </div>
  )
}
