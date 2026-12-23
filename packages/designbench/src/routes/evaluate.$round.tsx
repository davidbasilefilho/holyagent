/** @jsxImportSource react */
import {
  IconArrowLeft,
  IconArrowRight,
  IconBrandGithub,
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconFlag,
  IconFlagFilled,
  IconInfoCircle,
  IconLayoutColumns,
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconMaximize,
  IconMinimize,
  IconPointer,
  IconStar,
  IconStarFilled,
  IconTools,
} from "@tabler/icons-react"
import { useHotkeys } from "@tanstack/react-hotkeys"
import {
  createFileRoute,
  stripSearchParams,
  useChildMatches,
  useNavigate,
} from "@tanstack/react-router"
import { Activity, useRef, useState, ViewTransition } from "react"

import { Critique } from "../components/evaluate/critique.tsx"
import type { Passage } from "../components/evaluate/critique.tsx"
import { barStyle, cardStyle, useFloating } from "../components/evaluate/floating.ts"
import { evaluationHints } from "../components/evaluate/hints.ts"
import {
  holdGroup,
  judgedLines,
  judgedPoints,
  nextOpen,
  readOnlyWords,
  visionEntries,
} from "../components/evaluate/model.ts"
import { NotePopover, SavedNotePopover } from "../components/evaluate/note-popover.tsx"
import type { NoteDraft } from "../components/evaluate/note-popover.tsx"
import { ProgressSheet } from "../components/evaluate/progress.tsx"
import { Stage, useFrame } from "../components/evaluate/stage.tsx"
import type { Pane } from "../components/evaluate/stage.tsx"
import { StarRating, starWords } from "../components/evaluate/stars.tsx"
import { TerminalStages } from "../components/evaluate/terminal-stage.tsx"
import type { FramePick } from "../components/evaluate/terminal-stage.tsx"
import { StatusLabel, VisionPicker } from "../components/evaluate/visions.tsx"
import { MissingRound } from "../components/missing-round.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { SizePicker } from "../components/round/captures.tsx"
import { useSignIn } from "../components/session-control.tsx"
import { Block } from "../components/skeleton.tsx"
import { Button } from "../components/ui/button.tsx"
import { boxAnchor, Popover, pointAnchor } from "../components/ui/popover.tsx"
import type { Anchor } from "../components/ui/popover.tsx"
import { Segmented } from "../components/ui/segmented.tsx"
import { useToasts } from "../components/ui/toast.tsx"
import { Hint } from "../components/ui/tooltip.tsx"
import { useEvaluator } from "../db/evaluate.ts"
import type { Target } from "../db/evaluate.ts"
import { useBenchmark, useHuman, useSession } from "../db/hooks.ts"
import { PIN_PX } from "../frame/protocol.ts"
import type { Pick } from "../frame/protocol.ts"
import { frameOf } from "../lib/captures.ts"
import { cn } from "../lib/cn.ts"
import { marksOf, sameSpot } from "../lib/marks.ts"
import { useMedia, useWindowWidth } from "../lib/media.ts"
import { oneOfNumber } from "../lib/search.ts"
import { CONDITION_LABELS, VISIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import { scoreKey, scoreToStars } from "../shared/evaluation.ts"
import type { NoteRow, Reply } from "../shared/evaluation.ts"
import { GROUPS, HUMAN_GROUPS, HUMAN_GROUP_IDS, VERSUS, VERSUS_LABELS } from "../shared/groups.ts"
import type { Versus } from "../shared/groups.ts"
import { refsOf } from "../shared/refs.ts"
import { fullscreenSize, ALL_WIDTHS, isTerminal, nearestWidth, sizeOf } from "../shared/types.ts"

/**
 * Evaluating one round: the built design of one HolyAgent vision, live, under the toolbar, with the
 * scoring panel docked beside it (a sheet below it on a narrow screen) and the design centred in
 * the room the panel leaves. The baseline's vision opens beside it on demand, at the same size and
 * scroll, to compare against. The search names the vision, the width, the group scored and, while
 * the baseline is open, which of its visions (`against`). Under `/fullscreen` one design (`show`
 * names which) takes the whole window, or keeps the shape of the phone or tablet it is viewed at,
 * and the tools and the scoring float over it. Without a width the build fits the screen (the phone
 * build on a phone). A group past the first unscored one is never shown, so none is skipped.
 */
export const Route = createFileRoute("/evaluate/$round")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    vision: number
    width?: number
    group?: string
    against?: number
    show?: "baseline"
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
    ...(search.show === "baseline" ? { show: "baseline" } : {}),
  }),
  // Defaults stay out of the address, so a plain link is already the canonical one.
  search: { middlewares: [stripSearchParams({ vision: 1 })] },
  component: EvaluateRoute,
})

/** The gap around the floating tools, and the room the toolbar takes above the design. */
const GAP = 12
const TOOLBAR = 64
/** The space kept around a phone or a tablet in full screen, in CSS pixels. */
const DEVICE_EDGE = 16
/**
 * How much of the panel shows on a phone while it is folded down: the group, its stars and its
 * comparison.
 */
const PEEK = 268
/**
 * The height of the floating bar in full screen, which its scoring card stays clear of: one row, or
 * two on a phone with the tools open.
 */
const BAR = { one: 46, two: 82 } as const
/** The width of the floating scoring panel on a wide screen: 24 rem. */
const PANEL = 384

/** Sets the direction the next group arrives from, for the step transition's CSS. */
const stepping = (direction: "forward" | "back") => {
  document.documentElement.dataset.step = direction
}

/** The condition a person evaluates; the baseline is only opened beside it. */
const EVALUATED: Condition = "holyagent"

const TOOL =
  "press inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[0.875rem] font-semibold text-ink max-sm:px-1.5 hover:bg-ink/6 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-45"

function EvaluateRoute() {
  const { round } = Route.useParams()
  const data = useBenchmark()
  return data.ready && !data.rounds.some((row) => row.id === round) ? (
    <MissingRound id={round} />
  ) : (
    <EvaluatePage />
  )
}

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
  const phone = useMedia("(max-width: 639px)")

  const fullscreen = useChildMatches({
    select: (matches) => matches.some((match) => match.routeId === "/evaluate/$round/fullscreen"),
  })
  const windowWidth = useWindowWidth()
  // In full screen the design has the window to itself until the tools or the scoring are opened.
  const [toolsOpen, setToolsOpen] = useState(false)
  const [scoring, setScoring] = useState(false)
  const floating = useFloating({ x: 1, y: 1 }, () => setToolsOpen((open) => !open))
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
  // The saved note opened from its pin; it stays while its popover folds away.
  const [saved, setSaved] = useState<{ note: NoteRow; at: Anchor } | undefined>(undefined)
  const [savedOpen, setSavedOpen] = useState(false)
  const [scale, setScale] = useState(1)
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
  const signedOut = session.configured && session.user === null
  const { signIn, working } = useSignIn()
  const type = run?.type ?? round?.type ?? "web"
  const terminal = isTerminal(type)
  // Without a chosen width the build that fits the screen is shown at its real scale; a terminal is
  // shown at the size its type opens at.
  const chosenWidth = terminal
    ? sizeOf(type, search.width).width
    : (search.width ?? (wide ? 1280 : tablet ? 768 : 375))
  const device: ReturnType<typeof fullscreenSize> =
    fullscreen && !terminal
      ? fullscreenSize(type, chosenWidth, windowWidth)
      : { width: chosenWidth }
  const frameWidth = device.width
  // A note made on a design that takes the whole window also belongs to the offered width nearest to
  // the window's, so its pin shows there too.
  const offeredWidth = fullscreen && !terminal ? nearestWidth(frameWidth) : frameWidth
  const terminalSize = sizeOf(type, search.width)
  const hints = evaluationHints(type)
  // The baseline opens beside the design on demand, at its vision of the same number unless another
  // is picked.
  const against = search.against
  const comparing = against !== undefined && !fullscreen
  // Full screen shows one design; anywhere else the evaluated one is always in view.
  const alone = fullscreen && search.show === "baseline" && baselineRun !== undefined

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
  const annotating = annotatingAt === `${id}:${search.vision}`
  // The banner over the design: where a reply waits to be placed, or the gestures for someone who
  // has annotating on and has never written a note.
  const banner =
    awaiting !== undefined
      ? hints.awaiting
      : annotating && canWrite && !human.notes.some((row) => row.evaluator === who)
        ? hints.notes
        : undefined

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
  const numbered = mine.map((row, position) => ({ number: position + 1, row }))
  // The notes drawn on the design: the ones about this width or size, or about every one.
  const shown = numbered.filter(({ row }) =>
    terminal
      ? row.sizes === undefined || row.sizes.includes(terminalSize.label)
      : row.widths === undefined || row.widths.includes(offeredWidth),
  )
  const marks = marksOf(shown)
  const refs = [...new Set(mine.flatMap((row) => refsOf(row.note)))]

  // Every change of the address stays on the view that is open.
  const to = fullscreen ? "/evaluate/$round/fullscreen" : "/evaluate/$round"

  const go = (patch: Partial<typeof search>) =>
    void navigate({ to, search: (current) => ({ ...current, ...patch }), replace: true })

  const goVision = (_condition: Condition, vision: number) => {
    stepping("forward")
    void navigate({
      to,
      search: (current) => ({
        vision,
        ...(current.width === undefined ? {} : { width: current.width }),
        // The baseline follows to its vision of the same number.
        ...(current.against === undefined ? {} : { against: vision }),
        ...(current.show === undefined ? {} : { show: current.show }),
      }),
      replace: true,
    })
  }

  /** Shows one of the two designs in full screen; annotating is for the evaluated one alone. */
  const show = (condition: Condition) => {
    if (condition !== EVALUATED) annotate(false)
    void navigate({
      to,
      search: ({ show: _shown, ...rest }) =>
        condition === EVALUATED ? rest : { ...rest, show: "baseline" },
      replace: true,
    })
  }

  /**
   * Opens a design over the whole window, or goes back to the page around it. The design in view
   * grows from its place on the stage and returns to it.
   */
  const toggleFullscreen = (condition: Condition = EVALUATED) => {
    if (condition !== EVALUATED) annotate(false)
    closeNote()
    setSavedOpen(false)
    void navigate({
      to: fullscreen ? "/evaluate/$round" : "/evaluate/$round/fullscreen",
      search: ({ show: _shown, ...rest }) =>
        fullscreen || condition === EVALUATED ? rest : { ...rest, show: "baseline" },
      viewTransition: { types: ["fullscreen"] },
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

  /**
   * Turns annotating on or off for this vision, whatever the group in view; off hands the design
   * back untouched. It does not turn on for someone who cannot write, who is told why.
   */
  const annotate = (on: boolean) => {
    if (on && (run === undefined || alone)) return
    if (on && !canWrite) {
      toasts.add(readOnlyWords(session))
      return
    }
    setAnnotatingAt(on ? `${id}:${search.vision}` : undefined)
    if (on) return
    setNoteOpen(false)
    setSavedOpen(false)
    setAwaiting(undefined)
  }

  useHotkeys([
    ...(["0", "1", "2", "3", "4", "5"] as const).map((key) => ({
      hotkey: key,
      callback: () => rate(Number(key)),
    })),
    { hotkey: "A", callback: () => annotate(!annotating) },
    { hotkey: "F", callback: () => toggleFullscreen() },
  ])

  /** Opens the note form for what was picked, where the gesture ended; a reader is told why not. */
  const beginNote = (pick: Pick, at: Anchor) => {
    if (!canWrite) {
      frame.post({ type: "clear" })
      toasts.add(readOnlyWords(session))
      return
    }
    setAnchor(at)
    setDraft({ pick, quote: awaiting?.about.quote })
    setAbout(awaiting?.about)
    setAwaiting(undefined)
    setSavedOpen(false)
    setNoteOpen(true)
  }

  /** Opens the saved note of a pin clicked on the design, beside the pin. */
  const openPin = (noteId: string, at: Anchor) => {
    const note = mine.find((row) => row.id === noteId)
    if (note === undefined) return
    setNoteOpen(false)
    setSaved({ note, at })
    setSavedOpen(true)
  }

  /** A point of the design's own viewport, or a square of the screen there, as an anchor. */
  const placeOfFrame = (at: { readonly x: number; readonly y: number }, size = 0): Anchor => {
    const rect = frame.ref.current?.getBoundingClientRect()
    const drawn = rect === undefined ? 1 : rect.width / frameWidth
    return boxAnchor((rect?.left ?? 0) + at.x * drawn, (rect?.top ?? 0) + at.y * drawn, size)
  }

  const frame = useFrame({
    marks,
    // Someone who cannot write opens the notes from their pins with nothing to turn on.
    annotating: annotating || (!canWrite && !alone),
    reading: !canWrite,
    scale,
    onPin: (noteId, at) => openPin(noteId, placeOfFrame(at, PIN_PX)),
    onPick: (pick: Pick) => beginNote(pick, placeOfFrame(pick.anchor)),
    onEscape: () => {
      setNoteOpen(false)
      setSavedOpen(false)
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
      ...(terminal
        ? { sizes: [terminalSize.label] }
        : { widths: [...new Set([offeredWidth, frameWidth])] }),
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
    setSavedOpen(false)
    setNoteOpen(true)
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
  const edge = device.height === undefined ? 0 : DEVICE_EDGE
  const insets = fullscreen
    ? { top: edge, right: edge, bottom: edge, left: edge }
    : wide
      ? { top: TOOLBAR, right: panelOpen ? PANEL + GAP * 2 : GAP, bottom: GAP, left: GAP }
      : { top: TOOLBAR - 6, right: 8, bottom: PEEK + 8, left: 8 }
  const site =
    run === undefined || run.site === null ? undefined : `${run.site}vision/${search.vision}/`
  const baselineVision = against ?? search.vision
  const baselineSite =
    !(comparing || fullscreen) || baselineRun === undefined || baselineRun.site === null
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
      <Hint label="Show the baseline in full screen">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Show the baseline in full screen"
          onClick={() => toggleFullscreen("baseline")}>
          <IconMaximize aria-hidden size={18} />
        </Button>
      </Hint>
    </>
  )
  const panes: ReadonlyArray<Pane> = [
    {
      id: EVALUATED,
      src: site,
      title: `Vision ${search.vision} of the ${CONDITION_LABELS[EVALUATED]} build at ${frameWidth} px`,
      frameRef: frame.ref,
      hidden: alone,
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
      hidden: !(comparing || alone),
      ...(comparing ? { label: baselinePick } : {}),
    },
  ]
  const baselineFrame = frameOf(baselineRun, baselineVision, terminalSize.width)?.url

  return (
    <div
      aria-busy={!data.ready}
      data-fullscreen={fullscreen}
      className="relative h-[calc(100dvh-3.5rem)] overflow-hidden bg-bg data-[fullscreen=true]:h-dvh bg-[radial-gradient(var(--line-strong)_1px,transparent_1px)] [background-size:22px_22px]">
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
            view={comparing ? "both" : alone ? "baseline" : "evaluated"}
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
            marks={marks}
            draft={noteOpen ? draft?.pick.region : undefined}
            annotating={annotating}
            reading={!canWrite}
            onPin={openPin}
            onPick={(pick: FramePick, at) =>
              beginNote(
                {
                  ...pick,
                  kind: pick.region === undefined ? "page" : "area",
                  anchor: { x: 0, y: 0 },
                },
                pointAnchor(at.x, at.y),
              )
            }
          />
        ) : (
          <Stage
            panes={panes}
            width={frameWidth}
            deviceHeight={device.height}
            insets={insets}
            stacked={!tablet}
            bare={fullscreen && device.height === undefined}
            onScale={setScale}
          />
        )}
      </ViewTransition>

      <div
        role="toolbar"
        aria-label="Evaluation"
        data-floating
        style={fullscreen ? barStyle(floating.place) : undefined}
        className={cn(
          "absolute z-40 flex max-w-[calc(100%-1rem)] items-center gap-1 overflow-x-auto max-sm:gap-0 rounded-xl border border-line bg-surface/92 p-1 max-sm:p-0.5 shadow-panel backdrop-blur-md",
          fullscreen ? "max-sm:flex-wrap max-sm:gap-y-1" : "top-2 left-2 z-20 lg:top-3 lg:left-3",
        )}>
        <Hint
          label={
            toolsOpen ? "Close the tools, or drag to move" : "Open the tools, or drag to move"
          }>
          <button
            type="button"
            aria-label="Tools"
            aria-expanded={toolsOpen}
            {...floating.handle}
            className={cn(
              TOOL,
              "w-9 cursor-grab touch-none justify-center px-0 active:cursor-grabbing",
              !fullscreen && "hidden",
            )}>
            <IconTools aria-hidden size={18} className="text-ink-2" />
          </button>
        </Hint>
        <Hint label={scoring ? "Close the scoring" : `Score ${group.label}`}>
          <button
            type="button"
            aria-label={`Score ${group.label}`}
            aria-expanded={scoring}
            onClick={() => setScoring((open) => !open)}
            className={cn(TOOL, scoring && "bg-ink/8", !fullscreen && "hidden")}>
            <IconStarFilled
              aria-hidden
              size={18}
              className={cn("text-accent", stars === null && "hidden")}
            />
            <IconStar
              aria-hidden
              size={18}
              className={cn("text-ink-2", stars !== null && "hidden")}
            />
            <span className="max-sm:hidden">{group.label}</span>
          </button>
        </Hint>
        <div
          inert={fullscreen && !toolsOpen}
          className={cn(
            "grid transition-[grid-template-columns,opacity] duration-[var(--dur-3)] ease-[var(--ease-out)]",
            fullscreen && !toolsOpen ? "grid-cols-[0fr] opacity-0" : "shrink-0 grid-cols-[1fr]",
            fullscreen && "max-sm:order-last",
          )}>
          <div
            className={cn(
              "flex min-w-0 items-center gap-1 max-sm:gap-0",
              fullscreen && !toolsOpen && "overflow-hidden",
            )}>
            <Hint label={`Back to ${id}`}>
              <OriginLink
                to="/rounds/$round"
                params={{ round: id }}
                aria-label={`Back to ${id}`}
                className={cn(
                  TOOL,
                  "w-9 justify-center px-0 text-ink-2 hover:text-ink max-sm:w-8 max-sm:px-0",
                  // The way back is on the page that full screen returns to.
                  fullscreen && "hidden",
                )}>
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
              width={chosenWidth}
              onWidth={(width) => go({ width })}
              className={cn("shrink-0", fullscreen && !terminal && "max-sm:hidden")}
            />
            <span aria-hidden className="h-5 w-px shrink-0 bg-line max-sm:hidden" />
            <Segmented
              label="Design in view"
              value={alone ? "baseline" : EVALUATED}
              onValueChange={(value) => show(value === "baseline" ? "baseline" : EVALUATED)}
              disabled={baselineRun === undefined}
              choices={[EVALUATED, "baseline" as const].map((value) => ({
                value,
                label: CONDITION_LABELS[value],
              }))}
              className={cn(!fullscreen && "hidden")}
            />
            <Hint label={comparing ? "Close the baseline" : "Open the baseline beside this vision"}>
              <button
                type="button"
                aria-pressed={comparing}
                aria-label="Baseline"
                disabled={baselineRun === undefined}
                onClick={toggleCompare}
                className={cn(TOOL, comparing && "bg-ink/8", fullscreen && "hidden")}>
                <IconLayoutColumns aria-hidden size={18} className="text-ink-2" />
                <span className="max-xl:hidden">Baseline</span>
              </button>
            </Hint>
            <button
              type="button"
              disabled={working}
              onClick={signIn}
              className={cn(TOOL, "max-sm:hidden", !signedOut && "hidden")}>
              <IconBrandGithub aria-hidden size={18} className="text-ink-2" />
              Sign in to annotate
            </button>
            <Hint label={canWrite ? hints.notes : readOnlyWords(session).title}>
              <button
                type="button"
                aria-pressed={annotating}
                aria-label="Annotate"
                aria-keyshortcuts="A"
                disabled={run === undefined || alone}
                aria-disabled={!canWrite}
                onClick={() => annotate(!annotating)}
                className={cn(
                  TOOL,
                  signedOut && "sm:hidden",
                  !canWrite && "cursor-not-allowed opacity-45",
                  annotating && "bg-ink text-bg hover:bg-ink/85 active:bg-ink/75",
                )}>
                <IconPointer aria-hidden size={18} className={cn(!annotating && "text-ink-2")} />
                <span className="max-xl:hidden">Annotate</span>
              </button>
            </Hint>
            <ProgressSheet
              round={id}
              entries={entries}
              next={next}
              onGo={goVision}
              className={cn(fullscreen && "max-sm:hidden")}
            />
          </div>
        </div>
        <Hint label={fullscreen ? "Leave full screen" : "Show this vision in full screen"}>
          <button
            type="button"
            aria-label="Full screen"
            aria-pressed={fullscreen}
            aria-keyshortcuts="F"
            disabled={run === undefined}
            onClick={() => toggleFullscreen()}
            className={cn(
              TOOL,
              "w-9 justify-center px-0 max-sm:w-8 max-sm:px-0",
              fullscreen && "max-sm:ml-auto",
            )}>
            <IconMaximize
              aria-hidden
              size={18}
              className={cn("text-ink-2", fullscreen && "hidden")}
            />
            <IconMinimize
              aria-hidden
              size={18}
              className={cn("text-ink-2", !fullscreen && "hidden")}
            />
          </button>
        </Hint>
      </div>

      <div
        role="status"
        inert={banner === undefined}
        className={cn(
          "absolute top-[4.25rem] left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-[0.875rem] whitespace-nowrap text-bg shadow-panel transition-[opacity,translate] duration-[var(--dur-2)] ease-[var(--ease-out)]",
          awaiting === undefined && "pointer-events-none pr-4",
          banner === undefined && "-translate-y-2 opacity-0",
          fullscreen && "top-3",
        )}>
        <span>{banner ?? hints.notes}</span>
        <button
          type="button"
          onClick={() => setAwaiting(undefined)}
          className={cn(
            "press cursor-pointer rounded-full bg-bg/15 px-3 py-1 font-semibold hover:bg-bg/25 focus-visible:ring-2 focus-visible:ring-bg focus-visible:outline-none",
            awaiting === undefined && "hidden",
          )}>
          Cancel
        </button>
      </div>

      <button
        type="button"
        aria-label={`Show the scoring panel: ${group.label}`}
        inert={!wide || panelOpen || fullscreen}
        onClick={() => setPanelOpen(true)}
        className={cn(
          "press absolute top-3 right-3 z-20 inline-flex h-11 max-w-[18rem] cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface/96 pr-3.5 pl-3 text-[0.875rem] font-semibold text-ink shadow-panel backdrop-blur-md transition-[opacity,scale,translate] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none max-lg:hidden",
          (panelOpen || fullscreen) && "pointer-events-none translate-x-2 scale-95 opacity-0",
        )}>
        <IconLayoutSidebarRightExpand aria-hidden size={18} className="shrink-0 text-ink-2" />
        <span className="truncate">{group.label}</span>
        <span className="shrink-0 t-label font-normal t-num text-ink-3">
          {stars === null ? "Not scored" : starWords(stars)}
        </span>
      </button>

      <aside
        aria-label="Scoring"
        inert={fullscreen ? !scoring : wide && !panelOpen}
        className={cn(
          "absolute z-30 flex flex-col overflow-hidden border border-line bg-surface/96 shadow-panel backdrop-blur-md duration-[var(--dur-3)] ease-[var(--ease-out)]",
          fullscreen
            ? "w-[min(24rem,calc(100%-1.5rem))] rounded-2xl transition-[opacity,scale]"
            : "inset-x-0 bottom-0 h-[min(60dvh,34rem)] rounded-t-2xl transition-transform lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-3 lg:h-auto lg:w-[24rem] lg:rounded-2xl",
          fullscreen && !scoring && "pointer-events-none scale-95 opacity-0",
        )}
        style={
          fullscreen
            ? cardStyle(floating.place, toolsOpen && phone ? BAR.two : BAR.one)
            : {
                transform: wide
                  ? panelOpen
                    ? "none"
                    : `translateX(calc(100% + ${GAP * 2}px))`
                  : sheetUp
                    ? "none"
                    : `translateY(calc(100% - ${PEEK}px))`,
              }
        }>
        <button
          type="button"
          aria-label={sheetUp ? "Fold the panel down" : "Raise the panel"}
          aria-expanded={sheetUp}
          onClick={() => setSheetUp((up) => !up)}
          className={cn(
            "flex h-5 w-full shrink-0 cursor-pointer items-center justify-center lg:hidden",
            fullscreen && "hidden",
          )}>
          <span aria-hidden className="h-1 w-10 rounded-full bg-ink/20" />
        </button>

        <Activity mode={data.ready && round !== undefined ? "visible" : "hidden"}>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            <div className="sticky top-0 z-10 flex flex-col gap-1.5 bg-surface/96 px-5 pt-1 pb-2 backdrop-blur-md lg:pt-4 in-data-[fullscreen=true]:pt-4">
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
                      onClick={() => (fullscreen ? setScoring(false) : setPanelOpen(false))}
                      className={cn(!fullscreen && "max-lg:hidden")}>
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
                  You are reading{" "}
                  {session.allowedLogin === "" ? "the maintainer" : session.allowedLogin}'s
                  evaluation.{" "}
                  {session.configured
                    ? "Collaborators of the repository can sign in to score it."
                    : "GitHub sign-in is not set up on this deployment."}
                </span>
              </p>

              <div className={cn(fullscreen && "hidden")}>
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
              </div>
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
        known={refs}
        onSave={saveNote}
        onClose={closeNote}
      />
      <SavedNotePopover
        open={savedOpen}
        note={saved?.note}
        here={saved === undefined ? [] : sameSpot(saved.note, shown)}
        notes={numbered}
        known={refs}
        anchor={saved?.at}
        canWrite={canWrite}
        onOpen={(note) =>
          setSaved((current) => (current === undefined ? current : { ...current, note }))
        }
        onSave={(noteId, words) => evaluator.editNote(noteId, words)}
        onRemove={() => {
          if (saved !== undefined) evaluator.removeNote(saved.note.id)
        }}
        onClose={() => setSavedOpen(false)}
      />
    </div>
  )
}
