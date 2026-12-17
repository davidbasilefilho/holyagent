/**
 * The desktop rubric, version `desktop-v1`: web-v1's 15 criteria, with the same ids in the same
 * order, read for a desktop app in a resizable window. Sizes are window sizes in pixels (800x600,
 * 1280x800, 1680x1050), controls are read for a pointer and a keyboard together, and the platform
 * counts: native menus and shortcuts, the system theme and the window's own conventions. It is
 * frozen like web-v1: the judge prompt (`prompts/judge-desktop-v1.md`) embeds
 * {@link renderDesktopRubric} verbatim and its hash is pinned in `types/desktop/spec.ts`.
 */
import { DEFECT_GUIDE, MAX_SCORE } from "./web-v1.ts"
import type { Criterion, CriterionId } from "./web-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const DESKTOP_RUBRIC = "desktop-v1"

/** What 0, 500 and 1000 mean on every criterion before the criterion's own anchors narrow them. */
export const DESKTOP_SCALE_ANCHORS = {
  0: "nothing to judge or a total failure: the vision is absent, the starter placeholder or crashes, or the criterion's function is absent",
  500: "the criterion holds in the main flow, but a user meets a defect on it at some window size or state: two or more minor defects, or one major one",
  1000: "checked at 800x600, 1280x800 and 1680x1050 and in every state reached, with no defect found, and the choice is deliberate for the vision's concept",
} as const

/** The 15 desktop criteria, in the order of web-v1's. */
export const DESKTOP_CRITERIA = [
  {
    id: "design-system",
    label: "Design system",
    anchors: {
      0: "no system: the starter or unstyled controls",
      500: "a palette and type exist, but values are ad hoc (mixed radii, gaps, colours) or generic, or the app ignores the system theme",
      1000: "one token set drives every element; the concept shows in type, colour, shape, menus and dialogs, and the app follows the system light or dark setting; nothing is off-system",
    },
  },
  {
    id: "composition",
    label: "Composition",
    anchors: {
      0: "no ordered regions",
      500: "one focal point, but a competing panel or an unbalanced region (an empty half at 1680x1050)",
      1000: "one focal point, a reading order that follows the task, weight spread on purpose at all three window sizes, and the work object (the timeline) is the largest thing in the window",
    },
  },
  {
    id: "layout",
    label: "Layout and alignment",
    anchors: {
      0: "elements overlap or are clipped so content is lost",
      500: "the grid mostly holds, but a collision or clip in some state (a badge over a label, a control outside its panel, a jump when a task moves)",
      1000: "shared edges; no collision, clip or jump in any state, including during a drag, in a dialog and while the window is resized",
    },
  },
  {
    id: "spacing",
    label: "Spacing rhythm",
    anchors: {
      0: "no spacing logic",
      500: "a regular rhythm in most places, with gaps that are inconsistent, cramped or loose in some",
      1000: "every gap is a step of one scale; there is more space around a group than inside it",
    },
  },
  {
    id: "hierarchy",
    label: "Hierarchy",
    anchors: {
      0: "everything has equal weight",
      500: "primary content leads, but secondary content, toolbars or navigation compete",
      1000: "size, weight, colour and position rank everything; the task at hand leads in every state (a running timer dominates)",
    },
  },
  {
    id: "placement",
    label: "Placement and sizing",
    anchors: {
      0: "controls are missing or unreachable",
      500: "controls are present, but some are under 24 px, clipped, far from what they act on, or lost on short or overlapping items",
      1000: "every control is at least 24 px, frequent ones larger, next to what it acts on, never lost on small or overlapping items, and commands sit where the platform puts them (the menu bar for app-wide commands)",
    },
  },
  {
    id: "density",
    label: "Density",
    anchors: {
      0: "an unreadable crush, or an empty window",
      500: "readable, but titles are truncated or large regions are dead",
      1000: "the density fits a desktop tool at each window size, with no needless truncation and no dead space",
    },
  },
  {
    id: "contrast",
    label: "Contrast",
    anchors: {
      0: "text is unreadable",
      500: "body text passes 4.5:1, but some text or indicators fail (done text near 2.5:1), or a state is told by colour alone",
      1000: "all text passes 4.5:1, UI and focus indicators 3:1, in every state checked and in light and dark; no state is told by colour alone",
    },
  },
  {
    id: "responsiveness",
    label: "Responsiveness",
    anchors: {
      0: "unusable at a window size: the layout breaks or overflows at 800x600",
      500: "usable at all three sizes, but one has a real defect (a panel pushed out of view, the timeline cut, a scrollbar for the whole window, dead space at 1680x1050)",
      1000: "reflows smoothly while the window is dragged between sizes; nothing is clipped or stranded; every flow works at 800x600, 1280x800 and 1680x1050",
    },
  },
  {
    id: "interactivity",
    label: "Interactivity",
    anchors: {
      0: "no working control",
      500: "core flows work, but one lacks a control, a preview or a state (a dead button, no drop preview, no hover or pressed state)",
      1000: "every control works with hover, press, focus and disabled states; a pointer drag and its keyboard alternative both have a preview and an announcement; the shared keys and the menu commands work",
    },
  },
  {
    id: "motion",
    label: "Motion",
    anchors: {
      0: "none and jarring, or it stutters or tears the window",
      500: "motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured",
      1000: "motion explains each change and is fluid with no jank, including while the window resizes; reduced motion swaps in a non-motion cue",
    },
  },
  {
    id: "accessibility",
    label: "Accessibility",
    anchors: {
      0: "unusable by keyboard or screen reader",
      500: "the keyboard works and names are mostly right, with gaps (a focus trap, a hidden focus, a control without a name, a state shown only by colour)",
      1000: "a full keyboard path with visible focus and no trap, correct roles and names, announcements for results, managed focus in dialogs, and a list of the shortcuts in the interface",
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
      500: "the core parts are present, with one missing or partial (no stop control, no weekly view)",
      1000: "all present and working: timeline, drag (pointer and keyboard), add, edit, complete and remove, a timer to start, pause and stop against the timeline, a weekly review with plausible data, the shared keys, native menu commands, no network",
    },
  },
  {
    id: "distinctness",
    label: "Distinctness",
    anchors: {
      0: "the vision is absent or a copy of another",
      500: "differs in palette and some layout, but shares structure, type or motion with another",
      1000: "differs from the other four visions of the same run in layout, typography, colour and motion at a glance (scored within the run)",
    },
  },
] as const satisfies ReadonlyArray<Criterion & { readonly id: CriterionId }>

/**
 * The rubric as the judge prompt and the docs print it, in web-v1's layout: the scale anchors, then
 * each criterion with its three anchors.
 */
export const renderDesktopRubric = () =>
  [
    `Rubric ${DESKTOP_RUBRIC}. Every criterion is scored per vision as an integer from 0 to ${MAX_SCORE}.`,
    "",
    "Scale anchors for every criterion:",
    "",
    `- 0: ${DESKTOP_SCALE_ANCHORS[0]}`,
    `- 500: ${DESKTOP_SCALE_ANCHORS[500]}`,
    `- 1000: ${DESKTOP_SCALE_ANCHORS[1000]}`,
    "",
    DEFECT_GUIDE,
    "",
    ...DESKTOP_CRITERIA.flatMap((criterion) => [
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
