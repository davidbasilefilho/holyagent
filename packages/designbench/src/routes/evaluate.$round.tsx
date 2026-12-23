/** @jsxImportSource react */
import {
  IconArrowLeft,
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconFilePlus,
  IconFlag,
  IconFlagFilled,
  IconInfoCircle,
  IconLayoutColumns,
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconPencil,
  IconPointer,
  IconTrash,
} from "@tabler/icons-react"
import { useHotkeys } from "@tanstack/react-hotkeys"
import { createFileRoute, useNavigate, stripSearchParams } from "@tanstack/react-router"
import { Activity, useRef, useState, ViewTransition } from "react"

import { Critique } from "../components/evaluate/critique.tsx"
import type { Passage } from "../components/evaluate/critique.tsx"
import { evaluationHints } from "../components/evaluate/hints.ts"
import {
  holdGroup,
  judgedLines,
  judgedPoints,
  nextOpen,
  visionEntries,
} from "../components/evaluate/model.ts"
import { KIND_ICONS, NotePopover } from "../components/evaluate/note-popover.tsx"
import type { NoteDraft } from "../components/evaluate/note-popover.tsx"
import { ProgressSheet } from "../components/evaluate/progress.tsx"
import { Stage, useFrame } from "../components/evaluate/stage.tsx"
import type { Pane } from "../components/evaluate/stage.tsx"
import { StarRating, starWords } from "../components/evaluate/stars.tsx"
import { TerminalStages } from "../components/evaluate/terminal-stage.tsx"
import type { Area } from "../components/evaluate/terminal-stage.tsx"
import { StatusLabel, VisionPicker } from "../components/evaluate/visions.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { SizePicker } from "../components/round/captures.tsx"
import { Block } from "../components/skeleton.tsx"
import { Button } from "../components/ui/button.tsx"
import { Popover, pointAnchor } from "../components/ui/popover.tsx"
import type { Anchor } from "../components/ui/popover.tsx"
import { Segmented } from "../components/ui/segmented.tsx"
import { useToasts } from "../components/ui/toast.tsx"
import { Hint } from "../components/ui/tooltip.tsx"
import { useEvaluator } from "../db/evaluate.ts"
import type { Target } from "../db/evaluate.ts"
import { useBenchmark, useHuman, useSession } from "../db/hooks.ts"
import type { Mark, Pick } from "../frame/protocol.ts"
import { frameOf } from "../lib/captures.ts"
import { cn } from "../lib/cn.ts"
import { useMedia } from "../lib/media.ts"
import { oneOfNumber } from "../lib/search.ts"
import { CONDITION_LABELS, VISIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import { scoreKey, scoreToStars } from "../shared/evaluation.ts"
import type { NoteRow, Reply } from "../shared/evaluation.ts"
import {
  GROUPS,
  HUMAN_GROUPS,
  HUMAN_GROUP_IDS,
  VERSUS,
  VERSUS_LABELS,
  groupOf,
} from "../shared/groups.ts"
import type { Versus } from "../shared/groups.ts"
import { ALL_WIDTHS, isTerminal, sizeOf } from "../shared/types.ts"

/**
 * Evaluating one round: the built design of one HolyAgent vision, live, under the toolbar, with the
 * scoring panel docked beside it (a sheet below it on a narrow screen) and the design centred in
 * the room the panel leaves. The baseline's vision opens beside it on demand, at the same size and
 * scroll, to compare against. The search names the vision, the width, the group scored and, while
 * the baseline is open, which of its visions (`against`). Without a width the build fits the screen
 * (the phone build on a phone). A group past the first unscored one is never shown, so none is
 * skipped.
 */
export const Route = createFileRoute("/evaluate/$round")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    vision: number
    width?: number
    group?: string
    against?: number
  } => ({
    vision: oneOfNumber(search.vision, VISIONS, 1),
    ...(ALL_WIDTHS.some((width) => width === Number(search.width))
      ? { width: Number(search.width) }
      : {}),
    ...(typeof search.group === "string" && HUMAN_GROUP_IDS.some((id) => id === search.group)
      ? { group: search.group }
      : {}),
    ...(VISIONS.some((vision) => vision === Number(search.against))
      ? { against: Number(search.against) }
      : {}),
  }),
  // Defaults stay out of the address, so a plain link is already the canonical one.
  search: { middlewares: [stripSearchParams({ vision: 1 })] },
  component: EvaluatePage,
})

/** The gap around the floating tools, and the room the toolbar takes above the design. */
const GAP = 12
const TOOLBAR = 64
/**
 * How much of the panel shows on a phone while it is folded down: the group, its stars and its
 * comparison.
 */
const PEEK = 268
/** The width of the floating scoring panel on a wide screen: 24 rem. */
const PANEL = 384

/** Sets the direction the next group arrives from, for the step transition's CSS. */
const stepping = (direction: "forward" | "back") => {
  document.documentElement.dataset.step = direction
}

/** The condition a person evaluates; the baseline is only opened beside it. */
const EVALUATED: Condition = "holyagent"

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
  // Where annotating is on: a group of a vision of a round. Any other group is off, so every group
  // opens with the design free for the evaluator to use before they note anything.
  const [annotatingAt, setAnnotatingAt] = useState<string | undefined>(undefined)
  // The saved note being edited in the panel.
  const [editing, setEditing] = useState<string | undefined>(undefined)
  // Where the design in view is scrolled to, so a baseline opened later starts at the same place.
  const scrolled = useRef({ x: 0, y: 0 })

  const round = data.rounds.find((row) => row.id === id)
  const run = data.runs.find((row) => row.round === id && row.condition === EVALUATED)
  const baselineRun = data.runs.find((row) => row.round === id && row.condition === "baseline")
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
  // The baseline opens beside the design on demand, at its vision of the same number unless another
  // is picked.
  const against = search.against
  const comparing = against !== undefined

  const entries = visionEntries(human.scores, human.statuses, who, id)
  const entry = entries.find((row) => row.condition === EVALUATED && row.vision === search.vision)
  const scored = entry?.progress.scored ?? new Set<string>()
  const complete = entry?.progress.complete ?? false
  // The furthest group that may be shown: the first unscored one, or the last when all are.
  const limit = Math.min(entry?.progress.next ?? 0, HUMAN_GROUP_IDS.length - 1)
  const asked = HUMAN_GROUP_IDS.findIndex((candidate) => candidate === search.group)
  const index = asked === -1 ? limit : Math.min(asked, limit)
  const group = HUMAN_GROUPS[index] ?? GROUPS[0]
  const next = nextOpen(entries, EVALUATED, search.vision)
  const annotating = annotatingAt === `${id}:${search.vision}:${group.id}`

  const target: Target | undefined =
    run === undefined
      ? undefined
      : {
          evaluator: who,
          round: id,
          condition: EVALUATED,
          runId: run.runId,
          vision: search.vision,
          criterion: group.id,
        }
  const given = human.scores.find(
    (row) => row.id === scoreKey(who, id, EVALUATED, search.vision, group.id),
  )
  const stars = given === undefined ? null : scoreToStars(given.score)
  const versus = given?.versus
  const judged = { round: id, condition: EVALUATED, vision: search.vision }
  const lines = judgedLines(data.judgeScores, judged, group, type)
  const points = judgedPoints(data.judgeNotes, judged, group, type)
  const mine = human.notes.filter(
    (row) =>
      row.evaluator === who &&
      row.round === id &&
      row.condition === EVALUATED &&
      row.vision === search.vision,
  )
  // A note belongs to the group it was made under, or to the group of the criterion an older one
  // names.
  const here = mine.filter((row) => groupOf(row.criterion) === group.id)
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

  const goVision = (_condition: Condition, vision: number) => {
    stepping("forward")
    void navigate({
      search: (current) => ({
        vision,
        ...(current.width === undefined ? {} : { width: current.width }),
        // The baseline follows to its vision of the same number.
        ...(current.against === undefined ? {} : { against: vision }),
      }),
      replace: true,
    })
  }

  const toggleCompare = () =>
    void navigate({
      search: ({ against: current, ...rest }) =>
        current === undefined ? { ...rest, against: search.vision } : rest,
      replace: true,
    })

  const step = (to: number) => {
    const bounded = Math.max(0, Math.min(to, limit))
    if (bounded === index) return
    stepping(bounded > index ? "forward" : "back")
    go({ group: HUMAN_GROUP_IDS[bounded] ?? group.id })
  }

  /**
   * Keeps the group in view once it is scored: without `group` in the address the page follows the
   * first unscored group, which a score moves on.
   */
  const stay = () => {
    const held = holdGroup(search.group, group.id)
    if (held !== undefined) go(held)
  }

  const rate = (value: number) => {
    if (target === undefined || !canWrite) return
    stay()
    evaluator.setStars(target, value, writer)
  }

  const compare = (value: Versus) => {
    if (target === undefined || !canWrite || stars === null) return
    stay()
    evaluator.setVersus(target, value, writer)
  }

  /** Turns note creation on or off for this group; off hands the design back untouched. */
  const annotate = (on: boolean) => {
    if (on && !canWrite) return
    setAnnotatingAt(on ? `${id}:${search.vision}:${group.id}` : undefined)
    if (on) return
    setNoteOpen(false)
    setAwaiting(undefined)
  }

  useHotkeys([
    ...(["0", "1", "2", "3", "4", "5"] as const).map((key) => ({
      hotkey: key,
      callback: () => rate(Number(key)),
    })),
    { hotkey: "A", callback: () => annotate(!annotating) },
  ])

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

  /** Opens the note of a pin clicked on the design for editing in the panel, in its own group. */
  const editPin = (noteId: string) => {
    const note = mine.find((row) => row.id === noteId)
    if (note === undefined) return
    const owner = HUMAN_GROUP_IDS.findIndex((candidate) => candidate === groupOf(note.criterion))
    setNoteOpen(false)
    setEditing(noteId)
    setPanelOpen(true)
    setSheetUp(true)
    if (owner !== -1 && owner !== index) step(owner)
  }

  const frame = useFrame({
    marks,
    annotating,
    onPin: editPin,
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
    // The two designs keep one scroll: whichever the person scrolls, the other follows.
    onScroll: (x: number, y: number) => {
      scrolled.current = { x, y }
      other.post({ type: "scroll", x, y })
    },
  })
  const other = useFrame({
    marks: [],
    onPick: () => undefined,
    onEscape: () => undefined,
    onScroll: (x: number, y: number) => {
      scrolled.current = { x, y }
      frame.post({ type: "scroll", x, y })
    },
    onReady: () => other.post({ type: "scroll", ...scrolled.current }),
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

  // On a wide screen the panel is docked at the right and the design is centred in the room left
  // beside it (scaled down when that is narrower than the design); below that the panel is a sheet
  // under the design, whose room ends above the part of the sheet that shows.
  const insets = wide
    ? { top: TOOLBAR, right: panelOpen ? PANEL + GAP * 2 : GAP, bottom: GAP, left: GAP }
    : { top: TOOLBAR - 6, right: 8, bottom: PEEK + 8, left: 8 }
  const site =
    run === undefined || run.site === null ? undefined : `${run.site}vision/${search.vision}/`
  const baselineVision = against ?? search.vision
  const baselineSite =
    !comparing || baselineRun === undefined || baselineRun.site === null
      ? undefined
      : `${baselineRun.site}vision/${baselineVision}/`
  const baselinePick = (
    <>
      <span className="t-label">{CONDITION_LABELS.baseline}</span>
      <Segmented
        label="Baseline vision"
        value={String(baselineVision)}
        onValueChange={(value) => go({ against: Number(value) })}
        choices={VISIONS.map((vision) => ({ value: String(vision), label: String(vision) }))}
      />
    </>
  )
  const panes: ReadonlyArray<Pane> = [
    {
      id: EVALUATED,
      src: site,
      title: `Vision ${search.vision} of the ${CONDITION_LABELS[EVALUATED]} build at ${frameWidth} px`,
      frameRef: frame.ref,
      ...(comparing
        ? {
            label: (
              <span className="truncate t-label">
                {CONDITION_LABELS[EVALUATED]}, vision {search.vision}
              </span>
            ),
          }
        : {}),
    },
    {
      id: "baseline",
      src: baselineSite,
      title: `Vision ${baselineVision} of the ${CONDITION_LABELS.baseline} build at ${frameWidth} px`,
      frameRef: other.ref,
      hidden: !comparing,
      label: baselinePick,
    },
  ]
  const baselineFrame = frameOf(baselineRun, baselineVision, terminalSize.width)?.url

  return (
    <div
      aria-busy={!data.ready}
      className="relative h-[calc(100dvh-3.5rem)] overflow-hidden bg-bg bg-[radial-gradient(var(--line-strong)_1px,transparent_1px)] [background-size:22px_22px]">
      <h1 className="sr-only">
        Evaluate {id}: {CONDITION_LABELS[EVALUATED]}, vision {search.vision}
      </h1>

      <ViewTransition
        key={`${EVALUATED}-${search.vision}`}
        enter="vt-swap"
        exit="vt-swap"
        default="none">
        {terminal ? (
          <TerminalStages
            comparing={comparing}
            insets={insets}
            url={frameOf(run, search.vision, terminalSize.width)?.url}
            baselineUrl={baselineFrame}
            cols={terminalSize.width}
            rows={terminalSize.height ?? 0}
            title={`Vision ${search.vision} of the ${CONDITION_LABELS[EVALUATED]} build at ${terminalSize.label}, replayed`}
            baselineTitle={`Vision ${baselineVision} of the ${CONDITION_LABELS.baseline} build at ${terminalSize.label}, replayed`}
            heading={
              <span className="t-label">
                {CONDITION_LABELS[EVALUATED]}, vision {search.vision}
              </span>
            }
            baselineHeading={baselinePick}
            marks={areaMarks}
            draft={noteOpen ? draft?.pick.region : undefined}
            annotating={annotating}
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
          <Stage panes={panes} width={frameWidth} insets={insets} stacked={!tablet} />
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
          condition={EVALUATED}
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
        <Hint label={comparing ? "Close the baseline" : "Open the baseline beside this vision"}>
          <button
            type="button"
            aria-pressed={comparing}
            aria-label="Baseline"
            disabled={baselineRun === undefined}
            onClick={toggleCompare}
            className={cn(TOOL, comparing && "bg-ink/8")}>
            <IconLayoutColumns aria-hidden size={18} className="text-ink-2" />
            <span className="max-xl:hidden">Baseline</span>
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
        aria-label={`Show the scoring panel: ${group.label}`}
        inert={!wide || panelOpen}
        onClick={() => setPanelOpen(true)}
        className={cn(
          "press absolute top-3 right-3 z-20 inline-flex h-11 max-w-[18rem] cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface/96 pr-3.5 pl-3 text-[0.875rem] font-semibold text-ink shadow-panel backdrop-blur-md transition-[opacity,scale,translate] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-lg:hidden",
          panelOpen && "pointer-events-none translate-x-2 scale-95 opacity-0",
        )}>
        <IconLayoutSidebarRightExpand aria-hidden size={18} className="shrink-0 text-ink-2" />
        <span className="truncate">{group.label}</span>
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
                  Group {index + 1}{" "}
                  <span className="font-normal text-ink-3">of {HUMAN_GROUP_IDS.length}</span>
                </p>
                <div className="-mr-2 flex items-center">
                  <Hint label="Previous group">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Previous group"
                      disabled={index === 0}
                      onClick={() => step(index - 1)}>
                      <IconChevronLeft aria-hidden size={18} />
                    </Button>
                  </Hint>
                  <Hint label={index < limit ? "Next group" : "Score this group first"}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Next group"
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
              <ol className="flex gap-1" aria-label="Groups">
                {HUMAN_GROUPS.map((entryGroup, at) => {
                  const done = scored.has(entryGroup.id)
                  const reachable = at <= limit
                  return (
                    <li key={entryGroup.id} className="flex-1">
                      <button
                        type="button"
                        disabled={!reachable}
                        aria-current={at === index ? "step" : undefined}
                        aria-label={`${at + 1}. ${entryGroup.label}, ${done ? "scored" : "not scored"}`}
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
                key={`${search.vision}-${group.id}`}
                enter="vt-step"
                exit="vt-step"
                default="none">
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="t-section">{group.label}</h2>
                      <Popover
                        align="end"
                        title={`What counts in ${group.label}`}
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`What counts in ${group.label}`}
                            className="-mr-2">
                            <IconInfoCircle aria-hidden size={18} />
                          </Button>
                        }>
                        <p className="t-body text-ink-2">{group.counts}</p>
                      </Popover>
                    </div>
                    <p className="t-body text-ink-2">{group.gist}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <StarRating
                      label={`Stars for ${group.label}`}
                      value={stars}
                      disabled={!canWrite}
                      onValueChange={rate}
                    />
                    <p
                      role="status"
                      className={cn(
                        "t-label font-normal t-num",
                        // The empty stars already show it.
                        stars === null && evaluator.pending === 0 && "sr-only",
                      )}>
                      {evaluator.pending > 0
                        ? "Saving"
                        : stars === null
                          ? "Not scored"
                          : starWords(stars)}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    <p className="t-label">Compared with {CONDITION_LABELS.baseline}</p>
                    <Segmented
                      label={`${group.label} compared with the baseline`}
                      stretch
                      disabled={!canWrite || stars === null}
                      value={versus ?? ""}
                      onValueChange={(value) => {
                        const chosen = VERSUS.find((candidate) => candidate === value)
                        if (chosen !== undefined) compare(chosen)
                      }}
                      choices={VERSUS.map((value) => ({ value, label: VERSUS_LABELS[value] }))}
                    />
                  </div>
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
                lines={lines}
                points={points}
                revealed={versus !== undefined}
                canWrite={canWrite}
                answerAt={hints.answerAt}
                onReply={reply}
                onPoint={(passage) => {
                  setAwaiting(passage)
                  annotate(true)
                  setSheetUp(false)
                }}
              />

              <section aria-labelledby="notes-title" className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 id="notes-title" className="t-label">
                    Notes
                    <span className="ml-2 font-normal t-num text-ink-3">{here.length}</span>
                  </h3>
                  <div className="-mr-1.5 flex items-center gap-1">
                    <Hint
                      label={
                        annotating
                          ? "Turn annotation off to use the design again"
                          : "Turn annotation on to note the design"
                      }>
                      <Button
                        variant={annotating ? "primary" : "quiet"}
                        size="sm"
                        aria-pressed={annotating}
                        aria-keyshortcuts="A"
                        disabled={!canWrite}
                        onClick={() => annotate(!annotating)}>
                        <IconPointer aria-hidden size={16} />
                        Annotate
                      </Button>
                    </Hint>
                    <Hint label={`Add a note on the ${hints.whole.toLowerCase()}`}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Add a note on the ${hints.whole.toLowerCase()}`}
                        disabled={!canWrite}
                        onClick={(event) => wholePage(event.currentTarget)}>
                        <IconFilePlus aria-hidden size={18} />
                      </Button>
                    </Hint>
                  </div>
                </div>
                <p
                  className={cn(
                    "t-label font-normal",
                    (!annotating || here.length > 0) && "hidden",
                  )}>
                  {hints.notes}
                </p>
                <ol className="-mx-3 flex flex-col">
                  {here.map((note) => (
                    <ViewTransition key={note.id} enter="vt-item" exit="vt-item" default="none">
                      <SavedNote
                        note={note}
                        number={mine.indexOf(note) + 1}
                        disabled={!canWrite}
                        editing={editing === note.id}
                        onEdit={() => setEditing(note.id)}
                        onSave={(text) => {
                          evaluator.editNote(note.id, text)
                          setEditing(undefined)
                        }}
                        onCancel={() => setEditing(undefined)}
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
        criterion={group.label}
        onSave={saveNote}
        onClose={closeNote}
      />
    </div>
  )
}

/** The words of a saved note as a form: Ctrl or Cmd with Enter saves, Escape puts it back. */
function NoteEditor({
  note,
  onSave,
  onCancel,
}: {
  readonly note: NoteRow
  readonly onSave: (text: string) => void
  readonly onCancel: () => void
}) {
  const [text, setText] = useState(note.note)
  const save = () => {
    const words = text.trim()
    if (words !== "") onSave(words)
  }
  return (
    <form
      className="relative z-[1] flex flex-col gap-2 py-1"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}>
      <label className="sr-only" htmlFor={`edit-${note.id}`}>
        Edit the note on {note.element}
      </label>
      <textarea
        id={`edit-${note.id}`}
        autoFocus
        ref={(field) => field?.setSelectionRange(field.value.length, field.value.length)}
        rows={3}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            onCancel()
          }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            save()
          }
        }}
        className="field-sizing-content min-h-20 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 t-body text-ink outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25"
      />
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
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
 * One saved note: its pin number on the design, what it is on, its words, and a way to edit or
 * delete it. While `editing`, its words are a form in place.
 */
function SavedNote({
  note,
  number,
  disabled,
  editing,
  onEdit,
  onSave,
  onCancel,
  onReveal,
  onRemove,
}: {
  readonly note: NoteRow
  readonly number: number
  readonly disabled: boolean
  readonly editing: boolean
  readonly onEdit: () => void
  readonly onSave: (text: string) => void
  readonly onCancel: () => void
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
        <p className={cn("t-body", editing && "hidden")}>{note.note}</p>
        {/* mount-exception: each edit starts from the saved words, with focus in the field */}
        {editing ? <NoteEditor note={note} onSave={onSave} onCancel={onCancel} /> : null}
        <p
          className={cn(
            "line-clamp-2 t-label font-normal text-ink-3",
            note.about?.quote === undefined && "hidden",
          )}>
          Answers “{note.about?.quote}”
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={disabled || editing}
        aria-label={`Edit the note on ${note.element}`}
        onClick={onEdit}
        className="relative z-[1] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-100">
        <IconPencil aria-hidden size={16} />
      </Button>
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
