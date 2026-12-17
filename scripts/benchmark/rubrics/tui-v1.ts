/**
 * The terminal rubric, version `tui-v1`: web-v1's 15 criteria, with the same ids in the same order,
 * read for a terminal app. Sizes are terminal sizes in cells (80x24, 120x40, 160x50) instead of
 * widths in pixels, typography is what a terminal has (weight, italic, underline, inversion, glyphs
 * and spacing in cells), and controls are keys with their hints. It is frozen like web-v1: the
 * judge prompt (`prompts/judge-tui-v1.md`) embeds {@link renderTuiRubric} verbatim and its hash is
 * pinned in `types/tui/spec.ts`.
 */
import { DEFECT_GUIDE, MAX_SCORE } from "./web-v1.ts"
import type { Criterion, CriterionId } from "./web-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const TUI_RUBRIC = "tui-v1"

/** What 0, 500 and 1000 mean on every criterion before the criterion's own anchors narrow them. */
export const TUI_SCALE_ANCHORS = {
  0: "nothing to judge or a total failure: the vision is absent, the starter placeholder or crashes, or the criterion's function is absent",
  500: "the criterion holds in the main flow, but a user meets a defect on it at some terminal size or state: two or more minor defects, or one major one",
  1000: "checked at 80x24, 120x40 and 160x50 and in every state reached, with no defect found, and the choice is deliberate for the vision's concept",
} as const

/** The 15 terminal criteria, in the order of web-v1's. */
export const TUI_CRITERIA = [
  {
    id: "design-system",
    label: "Design system",
    anchors: {
      0: "no system: the terminal's defaults or the starter",
      500: "a palette and a glyph set exist, but they are applied ad hoc (mixed borders, stray colours, uneven emphasis) or are generic",
      1000: "one set of colours, borders, glyphs and emphasis drives every element; the concept shows in them and in dialogs; nothing is off-system",
    },
  },
  {
    id: "composition",
    label: "Composition",
    anchors: {
      0: "no ordered regions",
      500: "one focal point, but a competing panel or an unbalanced region (an empty half at 160x50)",
      1000: "one focal point, a reading order that follows the task, weight spread on purpose at all three sizes",
    },
  },
  {
    id: "layout",
    label: "Layout and alignment",
    anchors: {
      0: "panels overlap or text is cut so content is lost",
      500: "the grid mostly holds, but a collision, clip or wrap in some state (a label over a border, a line wrapping into the next panel, a jump on update)",
      1000: "columns and borders align; no collision, clip, stray wrap or jump in any state, including while a task is moved and when items overlap",
    },
  },
  {
    id: "spacing",
    label: "Spacing rhythm",
    anchors: {
      0: "no spacing logic: text runs into borders",
      500: "padding and gaps are mostly regular, but inconsistent, cramped or loose in some places",
      1000: "every gap and padding is a step of one scale in cells; there is more space around a group than inside it",
    },
  },
  {
    id: "hierarchy",
    label: "Hierarchy",
    anchors: {
      0: "everything has equal weight",
      500: "primary content leads, but secondary content or the key hints compete",
      1000: "colour, weight, inversion and position rank everything; the task at hand leads in every state (a running timer dominates)",
    },
  },
  {
    id: "placement",
    label: "Placement and key hints",
    anchors: {
      0: "actions are missing or there is no way to reach them",
      500: "actions exist, but some keys are undiscoverable, hints are clipped, or targets are lost on short or overlapping items",
      1000: "every action has a visible key hint near what it acts on, mouse targets are at least one full row, and nothing is lost on small or overlapping items",
    },
  },
  {
    id: "density",
    label: "Density",
    anchors: {
      0: "an unreadable crush, or an empty screen",
      500: "readable, but titles are truncated or large regions are dead",
      1000: "the density fits the job at each size, with no needless truncation and no dead space",
    },
  },
  {
    id: "contrast",
    label: "Contrast",
    anchors: {
      0: "text is unreadable",
      500: "body text passes 4.5:1 against its background, but some text or indicators fail (dim done text, a faint selection)",
      1000: "all text passes 4.5:1 and selection and focus indicators 3:1, in every state checked, and no state is told by colour alone",
    },
  },
  {
    id: "responsiveness",
    label: "Responsiveness",
    anchors: {
      0: "unusable at a size: the layout breaks or overflows at 80x24",
      500: "usable at all three sizes, but one has a real defect (a panel pushed off screen, the timeline cut, dead space at 160x50)",
      1000: "reflows deliberately on resize; nothing is cut or overflows; every flow works at 80x24, 120x40 and 160x50",
    },
  },
  {
    id: "interactivity",
    label: "Interactivity",
    anchors: {
      0: "no working key",
      500: "core flows work, but one lacks a key, a preview or a state (a dead binding, no preview while a task is moved)",
      1000: "every action works from the keyboard with selection and focus shown; moving a task by keys, and by mouse drag where the terminal allows, previews the slot and confirms the result",
    },
  },
  {
    id: "motion",
    label: "Motion",
    anchors: {
      0: "none and jarring, or it flickers or tears",
      500: "motion exists but is decorative, or state changes are unexplained, or it cannot be turned down",
      1000: "motion explains each change and runs smoothly with no flicker; a reduced-motion setting swaps in a non-motion cue",
    },
  },
  {
    id: "accessibility",
    label: "Accessibility",
    anchors: {
      0: "unusable without a mouse, or meaning carried by colour alone",
      500: "the keyboard path works, with gaps (a focus trap, a hidden focus, a state shown only by colour, no list of the keys)",
      1000: "a full keyboard path with visible focus and no trap, every state in text or glyph as well as colour, a help view of the keys, and usable with NO_COLOR set",
    },
  },
  {
    id: "data-feedback",
    label: "Data feedback",
    anchors: {
      0: "state changes are invisible",
      500: "changes show, but a count or a state is stale or inconsistent",
      1000: "every change shows at once; counts, progress and remaining time agree everywhere",
    },
  },
  {
    id: "brief-fit",
    label: "Brief fit",
    anchors: {
      0: "no part of the Tide brief",
      500: "the core parts are present, with one missing or partial (no stop key, no weekly view)",
      1000: "all present and working: timeline, moving tasks onto it (keys, and mouse where the terminal allows), add, edit, complete and remove, a timer to start, pause and stop against the timeline, a weekly review with plausible data, the shared keys, no network",
    },
  },
  {
    id: "distinctness",
    label: "Distinctness",
    anchors: {
      0: "the vision is absent or a copy of another",
      500: "differs in palette and some layout, but shares structure, glyphs or motion with another",
      1000: "differs from the other four visions of the same run in layout, typographic treatment, colour and motion at a glance (scored within the run)",
    },
  },
] as const satisfies ReadonlyArray<Criterion & { readonly id: CriterionId }>

/**
 * The rubric as the judge prompt and the docs print it, in web-v1's layout: the scale anchors, then
 * each criterion with its three anchors.
 */
export const renderTuiRubric = () =>
  [
    `Rubric ${TUI_RUBRIC}. Every criterion is scored per vision as an integer from 0 to ${MAX_SCORE}.`,
    "",
    "Scale anchors for every criterion:",
    "",
    `- 0: ${TUI_SCALE_ANCHORS[0]}`,
    `- 500: ${TUI_SCALE_ANCHORS[500]}`,
    `- 1000: ${TUI_SCALE_ANCHORS[1000]}`,
    "",
    DEFECT_GUIDE,
    "",
    ...TUI_CRITERIA.flatMap((criterion) => [
      `### ${criterion.id} (${criterion.label})`,
      "",
      `- 0: ${criterion.anchors[0]}`,
      `- 500: ${criterion.anchors[500]}`,
      `- 1000: ${criterion.anchors[1000]}`,
      "",
    ]),
  ]
    .join("\n")
    .trimEnd()
