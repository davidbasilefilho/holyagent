/** @jsxImportSource react */
import {
  IconArrowLeft,
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconFile,
  IconFlag,
  IconFlagFilled,
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconTrash,
} from "@tabler/icons-react"
import { useHotkeys } from "@tanstack/react-hotkeys"
import { createFileRoute, useNavigate, stripSearchParams } from "@tanstack/react-router"
import { Activity, useState, ViewTransition } from "react"

import { Critique } from "../components/evaluate/critique.tsx"
import type { Passage } from "../components/evaluate/critique.tsx"
import { evaluationHints } from "../components/evaluate/hints.ts"
import { nextOpen, visionEntries } from "../components/evaluate/model.ts"
import { KIND_ICONS, NotePopover } from "../components/evaluate/note-popover.tsx"
import type { NoteDraft } from "../components/evaluate/note-popover.tsx"
import { ProgressSheet } from "../components/evaluate/progress.tsx"
import { Stage, useFrame } from "../components/evaluate/stage.tsx"
import { StarRating, scaleWords, starWords } from "../components/evaluate/stars.tsx"
import { TerminalStage } from "../components/evaluate/terminal-stage.tsx"
import type { Area } from "../components/evaluate/terminal-stage.tsx"
import { StatusLabel, VisionPicker } from "../components/evaluate/visions.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { SizePicker } from "../components/round/captures.tsx"
import { Block } from "../components/skeleton.tsx"
import { Button } from "../components/ui/button.tsx"
import { Popover, pointAnchor } from "../components/ui/popover.tsx"
import type { Anchor } from "../components/ui/popover.tsx"
import { useToasts } from "../components/ui/toast.tsx"
import { Hint } from "../components/ui/tooltip.tsx"
import { useEvaluator } from "../db/evaluate.ts"
import type { Target } from "../db/evaluate.ts"
import { useBenchmark, useHuman, useSession } from "../db/hooks.ts"
import type { Mark, Pick } from "../frame/protocol.ts"
import { frameOf } from "../lib/captures.ts"
import { cn } from "../lib/cn.ts"
import { useMedia } from "../lib/media.ts"
import { criterionLabel, criterionOf, scaleAnchorsOf } from "../lib/rubric.ts"
import { oneOf, oneOfNumber } from "../lib/search.ts"
import { CONDITION_LABELS, CONDITIONS, VISIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import { scoreKey, scoreToStars } from "../shared/evaluation.ts"
import type { NoteRow, Reply } from "../shared/evaluation.ts"
import { CRITERION_IDS } from "../shared/rubric.ts"
import { ALL_WIDTHS, isTerminal, sizeOf } from "../shared/types.ts"

/**
 * Evaluating one round: the built design of one vision, live, full width at its real scale under
 * the toolbar, with the scoring panel a floating layer over it that folds away. The search names
 * the build, the vision, the width and the criterion; without a width the build fits the screen
 * (the phone build on a phone). A criterion past the first unscored one is never shown, so none is
 * skipped.
 */
export const Route = createFileRoute("/evaluate/$round")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    condition: Condition
    vision: number
    width?: number
    criterion?: string
  } => ({
    condition: oneOf(search.condition, CONDITIONS, "holyagent"),
    vision: oneOfNumber(search.vision, VISIONS, 1),
    ...(ALL_WIDTHS.some((width) => width === Number(search.width))
      ? { width: Number(search.width) }
      : {}),
    ...(typeof search.criterion === "string" && CRITERION_IDS.some((id) => id === search.criterion)
      ? { criterion: search.criterion }
      : {}),
  }),
  // Defaults stay out of the address, so a plain link is already the canonical one.
  search: { middlewares: [stripSearchParams({ condition: "holyagent", vision: 1 })] },
  component: EvaluatePage,
})

/** How long a first score stays in view before the next criterion slides in. */
const ADVANCE_MS = 480
/** The gap around the floating tools, and the room the toolbar takes above the design. */
const GAP = 12
const TOOLBAR = 64
/** How much of the panel shows on a phone while it is folded down: the criterion and its stars. */
const PEEK = 176
/** The width of the floating scoring panel on a wide screen: 24 rem. */
const PANEL = 384

/** Sets the direction the next criterion arrives from, for the step transition's CSS. */
const stepping = (direction: "forward" | "back") => {
  document.documentElement.dataset.step = direction
}

const TOOL =
  "press inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[0.875rem] font-semibold text-ink hover:bg-ink/6 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-45"

function EvaluatePage() {
  const { round: id } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const session = useSession()
  const data = useBenchmark()
  const human = useHuman()
  const evaluator = useEvaluator()
  const toasts = useToasts()
  const wide = useMedia("(min-width: 1024px)")
  const tablet = useMedia("(min-width: 768px)")

  const [panelOpen, setPanelOpen] = useState(true)
  const [sheetUp, setSheetUp] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [draft, setDraft] = useState<NoteDraft | undefined>(undefined)
  const [about, setAbout] = useState<Reply | undefined>(undefined)
  const [anchor, setAnchor] = useState<Anchor | undefined>(undefined)
  const [awaiting, setAwaiting] = useState<Passage | undefined>(undefined)

  const round = data.rounds.find((row) => row.id === id)
  const run = data.runs.find((row) => row.round === id && row.condition === search.condition)
  // Rows are keyed by the GitHub account id: an evaluator sees their own, anyone else the
  // maintainer's.
  const who = (session.canEvaluate ? session.user?.githubId : null) ?? session.allowedGithubId
  const writer = (session.user?.login ?? "").toLowerCase()
  const canWrite = session.canEvaluate && run !== undefined
  const type = run?.type ?? round?.type ?? "web"
  const terminal = isTerminal(type)
  // Without a chosen width the build that fits the screen is shown at its real scale; a terminal is
  // shown at the size its type opens at.
  const frameWidth = terminal
    ? sizeOf(type, search.width).width
    : (search.width ?? (wide ? 1280 : tablet ? 768 : 375))
  const terminalSize = sizeOf(type, search.width)
  const hints = evaluationHints(type)

  const entries = visionEntries(human.scores, human.statuses, who, id)
  const entry = entries.find(
    (row) => row.condition === search.condition && row.vision === search.vision,
  )
  const scored = entry?.progress.scored ?? new Set<string>()
  const complete = entry?.progress.complete ?? false
  // The furthest criterion that may be shown: the first unscored one, or the last when all are.
  const limit = Math.min(entry?.progress.next ?? 0, CRITERION_IDS.length - 1)
  const asked = CRITERION_IDS.findIndex((criterion) => criterion === search.criterion)
  const index = asked === -1 ? limit : Math.min(asked, limit)
  const criterion: string = CRITERION_IDS[index] ?? "design-system"
  const next = nextOpen(entries, search.condition, search.vision)

  const target: Target | undefined =
    run === undefined
      ? undefined
      : {
          evaluator: who,
          round: id,
          condition: search.condition,
          runId: run.runId,
          vision: search.vision,
          criterion,
        }
  const given = human.scores.find(
    (row) => row.id === scoreKey(who, id, search.condition, search.vision, criterion),
  )
  const stars = given === undefined ? null : scoreToStars(given.score)
  const line = data.judgeScores.find(
    (row) =>
      row.round === id &&
      row.condition === search.condition &&
      row.vision === search.vision &&
      row.criterion === criterion,
  )
  const points = data.judgeNotes
    .filter(
      (row) =>
        row.round === id &&
        row.condition === search.condition &&
        row.vision === search.vision &&
        row.criterion === criterion,
    )
    .toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const mine = human.notes.filter(
    (row) =>
      row.evaluator === who &&
      row.round === id &&
      row.condition === search.condition &&
      row.vision === search.vision,
  )
  const here = mine.filter((row) => row.criterion === criterion)
  const marks: ReadonlyArray<Mark> = mine.flatMap((row, position) =>
    row.widths === undefined || row.widths.includes(frameWidth)
      ? [
          {
            id: row.id,
            label: String(position + 1),
            ...(row.selector === undefined ? {} : { selector: row.selector }),
            ...(row.region === undefined ? {} : { region: row.region }),
          },
        ]
      : [],
  )

  // The areas of the notes drawn on a terminal frame: the ones about this size, or about every size.
  const areaMarks = mine.flatMap((row, position) =>
    terminal &&
    row.region !== undefined &&
    (row.sizes === undefined || row.sizes.includes(terminalSize.label))
      ? [{ id: row.id, label: String(position + 1), region: row.region }]
      : [],
  )

  const go = (patch: Partial<typeof search>) =>
    void navigate({ search: (current) => ({ ...current, ...patch }), replace: true })

  const goVision = (condition: Condition, vision: number) => {
    stepping("forward")
    void navigate({
      search: (current) => ({
        condition,
        vision,
        ...(current.width === undefined ? {} : { width: current.width }),
      }),
      replace: true,
    })
  }

  const step = (to: number) => {
    const bounded = Math.max(0, Math.min(to, limit))
    if (bounded === index) return
    stepping(bounded > index ? "forward" : "back")
    go({ criterion: CRITERION_IDS[bounded] ?? criterion })
  }

  const rate = (value: number) => {
    if (target === undefined || !canWrite) return
    const fresh = !scored.has(criterion)
    evaluator.setStars(target, value, writer)
    if (!fresh || index >= CRITERION_IDS.length - 1) return
    const from = criterion
    const to = CRITERION_IDS[index + 1] ?? from
    // A first score stays in view for a moment, then the next criterion slides in, unless the
    // evaluator has moved on by then.
    window.setTimeout(() => {
      stepping("forward")
      void navigate({
        search: (current) =>
          current.criterion === undefined || current.criterion === from
            ? { ...current, criterion: to }
            : current,
        replace: true,
      })
    }, ADVANCE_MS)
  }

  useHotkeys(
    (["0", "1", "2", "3", "4", "5"] as const).map((key) => ({
      hotkey: key,
      callback: () => rate(Number(key)),
    })),
  )

  /** Opens the note form for what was picked, where the gesture ended; a reader is told why not. */
  const beginNote = (pick: Pick, at: Anchor) => {
    if (!canWrite) {
      frame.post({ type: "clear" })
      toasts.add({
        title: "Read only",
        description: "Only collaborators of the repository can write notes.",
      })
      return
    }
    setAnchor(at)
    setDraft({ pick, quote: awaiting?.about.quote })
    setAbout(awaiting?.about)
    setAwaiting(undefined)
    setNoteOpen(true)
  }

  const frame = useFrame({
    marks,
    onPick: (pick: Pick) => {
      const rect = frame.ref.current?.getBoundingClientRect()
      const scale = rect === undefined ? 1 : rect.width / frameWidth
      beginNote(
        pick,
        pointAnchor(
          (rect?.left ?? 0) + pick.anchor.x * scale,
          (rect?.top ?? 0) + pick.anchor.y * scale,
        ),
      )
    },
    onEscape: () => {
      setNoteOpen(false)
      setAwaiting(undefined)
    },
  })

  const closeNote = () => {
    setNoteOpen(false)
    frame.post({ type: "clear" })
  }

  const saveNote = (note: string) => {
    if (target === undefined || draft === undefined) return
    const { pick } = draft
    evaluator.addNote(target, `n${Date.now().toString(36)}`, {
      element: pick.element,
      note,
      // A web note names the width it was made at, and a terminal note the size, as `80x24`.
      ...(terminal ? { sizes: [terminalSize.label] } : { widths: [frameWidth] }),
      ...(pick.selector === undefined ? {} : { selector: pick.selector }),
      ...(pick.region === undefined ? {} : { region: pick.region }),
      ...(pick.pattern === undefined ? {} : { pattern: pick.pattern }),
      ...(about === undefined ? {} : { about }),
    })
    closeNote()
  }

  const openNote = (at: Anchor, value: NoteDraft, answers: Reply | undefined) => {
    setAnchor(at)
    setDraft(value)
    setAbout(answers)
    setNoteOpen(true)
  }

  const wholePage = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect()
    openNote(
      pointAnchor(rect.left + rect.width / 2, rect.bottom),
      { pick: { kind: "page", element: "Whole page", anchor: { x: 0, y: 0 } }, quote: undefined },
      undefined,
    )
  }

  const reply = (passage: Passage) =>
    openNote(
      passage.anchor,
      {
        pick: {
          kind: passage.element === "Whole page" ? "page" : "component",
          element: passage.element,
          anchor: { x: 0, y: 0 },
        },
        quote: passage.about.quote,
      },
      passage.about,
    )

  // The panel floats over the design, so it takes no room from it: the design keeps its full width
  // and real scale whether the panel is open or folded away.
  const insets = wide
    ? { top: TOOLBAR, right: GAP, bottom: 0, left: GAP }
    : { top: TOOLBAR - 6, right: 8, bottom: PEEK + 8, left: 8 }
  const site =
    run === undefined || run.site === null ? undefined : `${run.site}vision/${search.vision}/`
  // On a wide screen the open panel covers the right edge, so a terminal, which is text that must
  // not be hidden, is drawn in the room beside it.
  const terminalInsets = wide && panelOpen ? { ...insets, right: PANEL + GAP * 2 } : insets

  return (
    <div
      aria-busy={!data.ready}
      className="relative h-[calc(100dvh-3.5rem)] overflow-hidden bg-bg bg-[radial-gradient(var(--line-strong)_1px,transparent_1px)] [background-size:22px_22px]">
      <h1 className="sr-only">
        Evaluate {id}: {CONDITION_LABELS[search.condition]}, vision {search.vision}
      </h1>

      <ViewTransition
        key={`${search.condition}-${search.vision}`}
        enter="vt-swap"
        exit="vt-swap"
        default="none">
        {terminal ? (
          <TerminalStage
            url={frameOf(run, search.vision, terminalSize.width)?.url}
            cols={terminalSize.width}
            rows={terminalSize.height ?? 0}
            title={`Vision ${search.vision} of the ${CONDITION_LABELS[search.condition]} build at ${terminalSize.label}, replayed`}
            insets={terminalInsets}
            marks={areaMarks}
            draft={noteOpen ? draft?.pick.region : undefined}
            onArea={(area: Area, at) =>
              beginNote(
                {
                  kind: "area",
                  element: area.element,
                  region: area.region,
                  anchor: { x: 0, y: 0 },
                },
                pointAnchor(at.x, at.y),
              )
            }
          />
        ) : (
          <Stage
            src={site}
            width={frameWidth}
            title={`Vision ${search.vision} of the ${CONDITION_LABELS[search.condition]} build at ${frameWidth} px`}
            frameRef={frame.ref}
            insets={insets}
            align={wide && panelOpen ? "start" : "center"}
          />
        )}
      </ViewTransition>

      <div
        role="toolbar"
        aria-label="Evaluation"
        className="absolute top-2 left-2 z-20 flex max-w-[calc(100%-1rem)] items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface/92 p-1 shadow-panel backdrop-blur-md lg:top-3 lg:left-3">
        <Hint label={`Back to ${id}`}>
          <OriginLink
            to="/rounds/$round"
            params={{ round: id }}
            aria-label={`Back to ${id}`}
            className={cn(TOOL, "w-9 justify-center px-0 text-ink-2 hover:text-ink")}>
            <IconArrowLeft aria-hidden size={20} />
          </OriginLink>
        </Hint>
        <span aria-hidden className="h-5 w-px shrink-0 bg-line max-sm:hidden" />
        <VisionPicker
          entries={entries}
          condition={search.condition}
          vision={search.vision}
          onGo={goVision}
        />
        <span aria-hidden className="h-5 w-px shrink-0 bg-line max-sm:hidden" />
        <SizePicker
          type={type}
          label={terminal ? "Size" : "Width"}
          width={frameWidth}
          onWidth={(width) => go({ width })}
          className="shrink-0"
        />
        <span aria-hidden className="h-5 w-px shrink-0 bg-line max-sm:hidden" />
        <Hint label={`Note on the ${hints.whole.toLowerCase()}`}>
          <button
            type="button"
            aria-label={`Note on the ${hints.whole.toLowerCase()}`}
            disabled={!canWrite}
            onClick={(event) => wholePage(event.currentTarget)}
            className={TOOL}>
            <IconFile aria-hidden size={18} className="text-ink-2" />
            <span className="max-xl:hidden">{hints.whole}</span>
          </button>
        </Hint>
        <ProgressSheet round={id} entries={entries} next={next} onGo={goVision} />
      </div>

      <div
        role="status"
        inert={awaiting === undefined}
        className={cn(
          "absolute top-[4.25rem] left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-[0.875rem] whitespace-nowrap text-bg shadow-panel transition-[opacity,translate] duration-[var(--dur-2)] ease-[var(--ease-out)]",
          awaiting === undefined && "pointer-events-none -translate-y-2 opacity-0",
        )}>
        <span>{hints.awaiting}</span>
        <button
          type="button"
          onClick={() => setAwaiting(undefined)}
          className="press cursor-pointer rounded-full bg-bg/15 px-3 py-1 font-semibold hover:bg-bg/25 focus-visible:ring-2 focus-visible:ring-bg focus-visible:outline-none">
          Cancel
        </button>
      </div>

      <button
        type="button"
        aria-label={`Show the scoring panel: ${criterionLabel(criterion, type)}`}
        inert={!wide || panelOpen}
        onClick={() => setPanelOpen(true)}
        className={cn(
          "press absolute top-3 right-3 z-20 inline-flex h-11 max-w-[18rem] cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface/96 pr-3.5 pl-3 text-[0.875rem] font-semibold text-ink shadow-panel backdrop-blur-md transition-[opacity,scale,translate] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-lg:hidden",
          panelOpen && "pointer-events-none translate-x-2 scale-95 opacity-0",
        )}>
        <IconLayoutSidebarRightExpand aria-hidden size={18} className="shrink-0 text-ink-2" />
        <span className="truncate">{criterionLabel(criterion, type)}</span>
        <span className="shrink-0 t-label font-normal t-num text-ink-3">
          {stars === null ? "Not scored" : starWords(stars)}
        </span>
      </button>

      <aside
        aria-label="Scoring"
        inert={wide && !panelOpen}
        className={cn(
          "absolute z-30 flex flex-col overflow-hidden border border-line bg-surface/96 shadow-panel backdrop-blur-md transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]",
          "inset-x-0 bottom-0 h-[min(60dvh,34rem)] rounded-t-2xl",
          "lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-3 lg:h-auto lg:w-[24rem] lg:rounded-2xl",
        )}
        style={{
          transform: wide
            ? panelOpen
              ? "none"
              : `translateX(calc(100% + ${GAP * 2}px))`
            : sheetUp
              ? "none"
              : `translateY(calc(100% - ${PEEK}px))`,
        }}>
        <button
          type="button"
          aria-label={sheetUp ? "Fold the panel down" : "Raise the panel"}
          aria-expanded={sheetUp}
          onClick={() => setSheetUp((up) => !up)}
          className="flex h-5 w-full shrink-0 cursor-pointer items-center justify-center lg:hidden">
          <span aria-hidden className="h-1 w-10 rounded-full bg-ink/20" />
        </button>

        <Activity mode={data.ready && round !== undefined ? "visible" : "hidden"}>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            <div className="sticky top-0 z-10 flex flex-col gap-1.5 bg-surface/96 px-5 pt-1 pb-2 backdrop-blur-md lg:pt-4">
              <div className="flex items-center justify-between gap-2">
                <p className="t-label t-num">
                  Criterion {index + 1}{" "}
                  <span className="font-normal text-ink-3">of {CRITERION_IDS.length}</span>
                </p>
                <div className="-mr-2 flex items-center">
                  <Hint label="Previous criterion">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Previous criterion"
                      disabled={index === 0}
                      onClick={() => step(index - 1)}>
                      <IconChevronLeft aria-hidden size={18} />
                    </Button>
                  </Hint>
                  <Hint label={index < limit ? "Next criterion" : "Score this criterion first"}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Next criterion"
                      disabled={index >= limit}
                      onClick={() => step(index + 1)}>
                      <IconChevronRight aria-hidden size={18} />
                    </Button>
                  </Hint>
                  <Hint
                    label={
                      entry?.status === "revisit" ? "Take off the revisit mark" : "Mark to revisit"
                    }>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Mark to revisit"
                      aria-pressed={entry?.status === "revisit"}
                      disabled={!canWrite || target === undefined}
                      onClick={() => {
                        if (target === undefined) return
                        const { criterion: _criterion, ...vision } = target
                        evaluator.setRevisit(vision, entry?.status !== "revisit")
                      }}>
                      <IconFlagFilled
                        aria-hidden
                        size={18}
                        className={cn("text-holyagent", entry?.status !== "revisit" && "hidden")}
                      />
                      <IconFlag
                        aria-hidden
                        size={18}
                        className={cn(entry?.status === "revisit" && "hidden")}
                      />
                    </Button>
                  </Hint>
                  <Hint label="Hide the panel">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Hide the panel"
                      onClick={() => setPanelOpen(false)}
                      className="max-lg:hidden">
                      <IconLayoutSidebarRightCollapse aria-hidden size={18} />
                    </Button>
                  </Hint>
                </div>
              </div>
              <ol className="flex gap-1" aria-label="Criteria">
                {CRITERION_IDS.map((criterionId, at) => {
                  const done = scored.has(criterionId)
                  const reachable = at <= limit
                  return (
                    <li key={criterionId} className="flex-1">
                      <button
                        type="button"
                        disabled={!reachable}
                        aria-current={at === index ? "step" : undefined}
                        aria-label={`${at + 1}. ${criterionLabel(criterionId, type)}, ${done ? "scored" : "not scored"}`}
                        onClick={() => step(at)}
                        className="group block w-full cursor-pointer py-1.5 outline-none disabled:cursor-not-allowed">
                        <span
                          className={cn(
                            "block h-1.5 rounded-full transition-[background-color,scale] duration-[var(--dur-2)] group-focus-visible:ring-2 group-focus-visible:ring-accent group-enabled:group-hover:scale-y-[1.6]",
                            at === index
                              ? "bg-ink"
                              : done
                                ? "bg-accent"
                                : reachable
                                  ? "bg-ink/25"
                                  : "bg-ink/8",
                          )}
                        />
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>

            <div className="flex flex-col gap-7 px-5 pt-2 pb-6">
              <ViewTransition
                key={`${search.condition}-${search.vision}-${criterion}`}
                enter="vt-step"
                exit="vt-step"
                default="none">
                <div className="flex flex-col gap-3">
                  <h2 className="t-section">{criterionLabel(criterion, type)}</h2>
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <StarRating
                      label={`Stars for ${criterionLabel(criterion, type)}`}
                      value={stars}
                      disabled={!canWrite}
                      onValueChange={rate}
                    />
                    <p role="status" className="t-label font-normal t-num">
                      {evaluator.pending > 0
                        ? "Saving"
                        : stars === null
                          ? "Not scored"
                          : starWords(stars)}
                    </p>
                  </div>
                  {/* The scale is a legend, not a score: its marks are plain numbers in the quiet ink, so
                      they never read as stars someone gave. */}
                  <dl
                    aria-label="What the stars mean"
                    className="mt-1 flex flex-col gap-2.5 border-l-2 border-line pl-3">
                    {([1000, 500, 0] as const).map((score) => (
                      <div
                        key={score}
                        className="grid grid-cols-[4.25rem_1fr] items-baseline gap-3">
                        <dt className="t-label font-normal t-num whitespace-nowrap text-ink-3">
                          {scaleWords(scoreToStars(score))}
                        </dt>
                        <dd className="t-body text-ink-2">
                          {criterionOf(criterion, type)?.anchors[score] ??
                            scaleAnchorsOf(type)[score]}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </ViewTransition>

              <div
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl bg-pass/10 px-4 py-3 ring-1 ring-pass/20 ring-inset",
                  !complete && "hidden",
                )}>
                <StatusLabel entry={entry} className="text-ink" />
                <Button
                  variant="primary"
                  size="sm"
                  disabled={next === undefined}
                  onClick={() => {
                    if (next !== undefined) goVision(next.condition, next.vision)
                  }}>
                  Next vision
                  <IconArrowRight aria-hidden size={16} />
                </Button>
              </div>

              <p
                className={cn(
                  "flex items-start gap-2 t-label font-normal text-ink-2",
                  canWrite && "hidden",
                )}>
                <IconEye aria-hidden size={16} className="mt-0.5 shrink-0 text-ink-3" />
                <span>
                  Reading {session.allowedLogin === "" ? "the maintainer" : session.allowedLogin}'s
                  evaluation.{" "}
                  {session.configured
                    ? `Collaborators with ${session.minPermission} access to ${session.repository === "" ? "the repository" : session.repository} sign in to score.`
                    : "GitHub sign-in is not set up on this deployment."}
                </span>
              </p>

              <Critique
                line={line}
                points={points}
                revealed={stars !== null}
                canWrite={canWrite}
                answerAt={hints.answerAt}
                onReply={reply}
                onPoint={(passage) => {
                  setAwaiting(passage)
                  setSheetUp(false)
                }}
              />

              <section aria-labelledby="notes-title" className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 id="notes-title" className="t-label">
                    Notes
                  </h3>
                  <span className="t-label font-normal t-num text-ink-3">{here.length}</span>
                </div>
                <p className={cn("t-body text-ink-2", here.length > 0 && "hidden")}>
                  {hints.notes}
                </p>
                <ol className="-mx-3 flex flex-col">
                  {here.map((note) => (
                    <ViewTransition key={note.id} enter="vt-item" exit="vt-item" default="none">
                      <SavedNote
                        note={note}
                        number={mine.indexOf(note) + 1}
                        disabled={!canWrite}
                        onReveal={() => frame.post({ type: "reveal", id: note.id })}
                        onRemove={() => evaluator.removeNote(note.id)}
                      />
                    </ViewTransition>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        </Activity>
        <Activity mode={data.ready && round !== undefined ? "hidden" : "visible"}>
          <div className="flex flex-col gap-4 p-5">
            <p
              className={cn("t-body text-ink-2", (!data.ready || round !== undefined) && "hidden")}>
              There is no round called {id}, so there is nothing to evaluate.
            </p>
            <Block className={cn("h-6 w-40", data.ready && "hidden")} />
            <Block className={cn("h-10 w-56", data.ready && "hidden")} />
            <Block className={cn("h-40", data.ready && "hidden")} />
          </div>
        </Activity>
      </aside>

      <NotePopover
        open={noteOpen}
        draft={draft}
        anchor={anchor}
        criterion={criterionLabel(criterion, type)}
        onSave={saveNote}
        onClose={closeNote}
      />
    </div>
  )
}

/** One saved note: its pin number on the design, what it is on, its words, and a way to delete it. */
function SavedNote({
  note,
  number,
  disabled,
  onReveal,
  onRemove,
}: {
  readonly note: NoteRow
  readonly number: number
  readonly disabled: boolean
  readonly onReveal: () => void
  readonly onRemove: () => void
}) {
  const Icon =
    KIND_ICONS[
      note.selector !== undefined ? "component" : note.region !== undefined ? "area" : "page"
    ]
  return (
    <li className="group relative flex gap-3 rounded-xl px-3 py-2.5 transition-colors duration-[var(--dur-1)] hover:bg-ink/[0.04] has-[button[data-reveal]:active]:bg-ink/[0.07]">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[0.75rem] font-semibold text-accent-ink t-num">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          data-reveal=""
          onClick={onReveal}
          aria-label={`Show note ${number} on the design: ${note.element}`}
          className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left t-label text-ink outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-accent">
          <Icon aria-hidden size={14} className="shrink-0 text-ink-2" />
          <span className="truncate">{note.element}</span>
        </button>
        <p className="t-body">{note.note}</p>
        <p
          className={cn(
            "line-clamp-2 t-label font-normal text-ink-3",
            note.about?.quote === undefined && "hidden",
          )}>
          Answers “{note.about?.quote}”
        </p>
      </div>
      <Popover
        title="Delete this note?"
        side="left"
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={`Delete the note on ${note.element}`}
            className="relative z-[1] -mr-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 max-lg:opacity-100">
            <IconTrash aria-hidden size={16} />
          </Button>
        }>
        <p className="t-body text-ink-2">It leaves the evaluation for good.</p>
        <Button size="sm" variant="primary" className="mt-3" onClick={onRemove}>
          Delete note
        </Button>
      </Popover>
    </li>
  )
}
