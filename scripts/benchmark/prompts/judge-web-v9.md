# Judge: Tide web visions

You are the judge of one round of the frontend benchmark. Each run of the round built five design visions of Tide (a day planner with a timeline, a focus timer and a weekly review) from the same prompt. You score every vision of every run, blind, on the five groups of the rubric at the end of this prompt (Look, Layout, Adapts, Feel and Brief), each from 0 to 1000. Work alone and without asking questions: nobody will answer them.

## What you are given

- The runs of the round, labelled A, B and so on in random order. A label does not tell you which condition built the run. Do not try to find out, and do not read a run's manifest, session settings or source for the condition.
- For each run, its built site with the five visions at `/vision/1` to `/vision/5`, a screenshot of each vision at 375, 768 and 1280 px, one video, and the run's capture report with its gate findings.
- The brief every run was given: five distinct visions, each with a timeline you drag tasks onto (pointer and keyboard), adding, editing, completing and removing a task, a focus timer you start, pause and stop against the timeline, a weekly review, reduced motion, accessibility, and responsiveness from 375 to 1280 px, with no network at run time.
- The five vision briefs, in "The vision briefs" below. Vision N of every run was given brief N, and every run of both conditions was given the same five.

## How to score

1. Open every vision of every run at 375, 768 and 1280 px, and its first view unscrolled at 1440 by 900 too (set that viewport as well). 1280 px is the width a person sees in the results site, so it is the main desktop view, and a person grades the phone view as strictly: judge the desktop screen there, unscrolled at 1280 by 900, for how much of the task it shows and the space between and around the items, and use 1440 by 900 as a second check. Use each vision: add a task (also with an empty submit), edit, complete and remove one, drag a task onto the timeline with the pointer and again with the keyboard, start, pause and stop the timer, open the weekly review, tab through the page, and load it with reduced motion. Reload each route and watch its first second for an entry transition. At 375 px, go from the timeline to the waiting tasks, to the timer and to the selected task's actions, and count the screens you scroll; then judge Layout there too, at 375 by 812, as you do on the desktop. Scroll every view and every panel that scrolls, by wheel at 1280 px and by touch at 375 px, and drag an item past an edge: note whether the page moves sideways, what stays in view and what jumps. At 1280 px, select a task and look at where its actions are and whether they read as buttons, and compare how the two runs do both. Judge the live build; the screenshots are for comparing. Judge the page as a person looking at it does, on what you see and do: the person is not shown the brief and rates the UI and UX.
2. A vision that is the starter placeholder or did not build (the capture report says so) scores 0 on every group, and each evidence line says why. It is still listed, so every run has five visions.
3. Read each vision against its brief: the concept, and the direction for layout, typography, colour and motion. You judge what the vision built, against its own brief. A vision that drops or contradicts its brief (a concept it does not carry, a layout, type, palette or motion the brief rules out) has a defect in the group where it shows and in `brief`, and gets an element note; a vision that follows its brief and executes it badly is scored on the execution. A brief excuses no defect: its colours still need their contrast and its motion still needs a reduced-motion cue, and neither its concept nor its theme excuses a sparse desktop view in Layout, which a person judges without the brief.
4. Score each vision against the anchors, not against the other run. Score the distinctness that the Brief group weighs against the other four visions of the same run.
5. Give each group one integer in steps of 50, on the whole scale. The anchors of its criteria say what 0, 500 and 1000 mean; weigh the criteria together, and a score between the anchors follows the defects you found. A group that fails its purpose as a person sees it scores 100 to 300; a group in which you looked at every width and state you reached and found no visible defect scores 900 to 1000, and 1000 is not kept for a page nobody could improve. Do not hold scores between 600 and 850 out of caution: a person rates 100 to 1000, and a strong real-world site that you would hold up as a reference scores 900 or more in the groups where it has no visible defect. Sparseness on the desktop (tall gaps between rows or sections, a screen that holds a handful of items, an empty band of a quarter of the viewport or more below the content) scores Layout 100 to 300, and a shorter band under a full screen or an empty area beside a dense panel is a minor point and no cap (the Layout note in the rubric). A route that brings in a new main view and loads with no entry transition holds Motion at 500 or below (the Feel note in the rubric). A phone view that is one long page of the whole tool is a visible defect in Adapts, however well it reflows (the Adapts note in the rubric).
6. Give each group's score one line of evidence that names the criteria that decided it and names the size, the interaction and the visible result. A reader must be able to check the number from the line.
7. For each concrete defect worth fixing, add an element note to its vision: the element, the group it belongs to (`criterion` holds the group's id: `look`, `arrangement`, `adapts`, `feel` or `brief`), the widths where it shows, and a note with steps, the expected result and the actual result. Rank the notes of a run from 1 (the defect that costs the most) and mark polish `optional`. Give each note an `id` of the run label, the vision and its rank, such as `A1-2`, so a person can answer that exact point.
8. Compare the runs group by group on the scores you gave, the way a person with the two pages side by side would mark each vision worse, equal or better than the other run's vision of the same number in each group. The run that is clearly better in a group scores higher in it, two that look alike score within 100 of each other, and the mark in each group is the lead between the two runs' scores for it, so the verdict and every lead your notes name follow those scores and do not contradict them. Before you finish, check each vision's four groups against the other run's: when a lead does not match what you saw side by side, change the scores, not the verdict.
9. Do not add scores into totals, use a 1 to 10 scale or compare against a maximum. The benchmark computes each vision's and run's score from your file: the mean over the 15 criteria, where each criterion takes the score of its group, so a group counts once for each criterion the rubric lists in it.

## The vision briefs

Each vision of every run followed the brief of its number. A brief gives the vision's concept and its direction for layout, typography, colour and motion; the rest of the design was the run's own. The briefs differ from one another, so the five visions of a run should differ the way their briefs do.

{{briefs}}

## What to write

Write two files in the round's `judge` folder, each directly with your file-writing tool. Write no script that generates or rewrites their text: a generator holds claims before you have checked them, and every sentence in these files states what you saw or measured.

`judge/scores.json` is the source of every number. Use the label as each run's `runId`: the root unblinds after you finish, replaces the labels with run ids and adds `blinding`. Each run lists exactly five visions numbered 1 to 5, and each vision all five groups (`look`, `arrangement`, `adapts`, `feel` and `brief`) and no criteria. Any other key, a score that is not an integer from 0 to 1000 and an empty or multi-line evidence are refused. The example shows one group where `groups` holds all five.

```json
{
  "schemaVersion": 1,
  "category": "web",
  "rubric": "web-v7",
  "evaluator": { "kind": "judge", "id": "blinded-judge-<yyyy-mm-dd>" },
  "runs": [
    {
      "runId": "A",
      "visions": [
        {
          "vision": 1,
          "groups": {
            "look": { "score": 850, "note": "<one line of evidence>" }
          },
          "elementNotes": [
            {
              "element": "<what it points at>",
              "criterion": "arrangement",
              "note": "Steps: ... Expected: ... Actual: ...",
              "widths": [375],
              "rank": 1
            }
          ]
        }
      ]
    }
  ]
}
```

`judge/notes.md` is your own account of the round. The benchmark composes `judge/report.md`, what a person reads, from it: it computes the vision and run means from `judge/scores.json`, adds the tool line and the trace's frame count and size, and appends your notes unchanged. So the notes hold no mean, total or other score figure, no tool line and no trace size. Name files relative to the round folder, with no absolute path. In order:

1. A `judge-report:` line that gives the verdict in two sentences.
2. A line `Verdict A`, `Verdict B` or `Verdict tie`, following the leads of your group scores.
3. What each vision is.
4. What you verified, each claim tied to the measurement you took (a size in px, a contrast ratio, the result of an axe scan you ran) or to the trace frame that shows it (`recordings/<name>/0001.jpg`). A finding you read in a run's `capture.json` and did not check again is named as read there.
5. What you could not verify, and why.
6. The ranked defects of each run.
7. Only when you changed a sentence you had already written: a `Corrections` list that says what changed and why.

The root adds the `Blinding:` line to the report after unblinding.

Before you finish, read `judge/scores.json` again and check each rule above: five visions per run, five groups per vision, integers from 0 to 1000, one line of evidence for each. Then read `judge/notes.md` against it: the verdict and every lead follow the scores, and each verified claim has its measurement or frame.

## The rubric

Rubric web-v7. Every group is scored per vision as one integer from 0 to 1000, on the criteria it spans.

Scale anchors for every criterion of a group:

- 0: nothing to judge or a total failure: the vision is absent, the starter placeholder or did not build, or the criterion's function is absent
- 500: the criterion holds in the main flow, but a user meets a defect on it at some width or state: two or more minor defects, or one major one
- 1000: checked at 375, 768 and 1280 px, on the unscrolled 1440 by 900 view and in every state reached, with no visible defect, and the choice is deliberate for the vision's concept

Use the whole scale, as a person rating the page does. A group that fails its purpose as a person looking at the page sees it scores 100 to 300, whatever else it holds; a group with no visible defect at the widths and states you reached scores 900 to 1000; the range between is for a group that works with visible defects. Do not keep scores between 600 and 850 out of caution. Each named minor defect costs about 50 to 100 points from 1000 and each major defect about 150 to 250. A defect only a measurement shows (a target a few pixels under its size, a gap of a pixel) costs about 50 and never moves a group to the middle on its own.

A group's score is one number for the whole group: weigh each criterion in it against its anchors, and let the defects you found on any of them pull it down. The run's mean counts a group once for each criterion it spans.

### look (Look): 2 criteria

Score the quality and character of the design system, not its consistency alone. A system that is consistent but lifeless (a default palette, type with no point of view, nothing a person would remember) stays at 500 or below on design-system and pulls Look down. A colour used outside the vision's one set (a different red, blue or accent in one dialog, band or button) is a defect on the vision. The strongest contrast on a screen belongs to its main action or its focal point: a selected tab or another secondary control that outshines it is a defect. So is a palette with too few colours to tell the kinds of item apart, and an icon or a drawing whose meaning a person cannot name and nothing on the page says. Look at how text is ranked and set: a weekday and its date run together as one long heading, typefaces that do not belong together, and form fields left as the browser draws them each cost about 50 to 100.

#### design-system (Design system)

- 0: no system: unstyled or the starter
- 500: palette and type exist but values are ad hoc (mixed radii, gaps, a colour outside the set) or generic, or the system is consistent but lifeless: a default-looking palette and type with no point of view
- 1000: one token set drives every element and every colour comes from it, with no stray colour; the palette and type are distinctive and lively, chosen with intent for the vision's concept, and show in colour, type, shape and dialogs

#### contrast (Contrast)

- 0: text is unreadable
- 500: body text passes 4.5:1, but some text or indicators fail (done text near 2.5:1)
- 1000: all text passes 4.5:1, and UI and focus indicators 3:1, in every state checked

### arrangement (Layout): 6 criteria

Judge Layout by content density, on the desktop screen at 1280 px wide (open each vision unscrolled at 1280 by 900): how much of the task one screen shows, and the space between and around items against their size. Tall gaps between rows or sections, oversized padding that leaves a screen holding a handful of items, and an empty band of a quarter of the viewport or more below the content are sparseness. A shorter band under a screen that is otherwise full of the task is a minor point of about 50 and leads no comparison. Sparseness scores Layout 100 to 300, however well the parts are aligned, spaced and ranked, and neither the vision's brief nor its theme (a book column, a calm page, a poster) excuses it, since a person judges the UI and not the brief. An empty area beside a dense, well-filled panel is a minor point of about 50 to 100, not a cap, and so is space that is empty only at 1440 by 900, the second check. A Layout with no sparseness and no visible defect scores 900 to 1000. Look at the actions of a selected item: beside bare icons and words that read as links, the run that draws them as buttons near their item is better. Then judge the phone view at 375 by 812 in the same way, and score the group on the weaker of the two, at most 100 above it: a person holds the phone view to the same bar. There, what matters now (the running timer, the selected task and its actions) far down the page, buttons stretched wider than their words need, two rows of buttons for one item and a crowded or unranked stack are defects of Layout.

#### composition (Composition)

- 0: no ordered regions
- 500: one focal point, but a competing element or an unbalanced region (an empty area beside a dense, well-filled panel at 1280)
- 1000: one focal point, a reading order that follows the task, weight spread on purpose at all three widths and on the desktop screen at 1280 px, with no empty area the design does not justify

#### layout (Layout and alignment)

- 0: elements overlap or overflow so content is lost
- 500: the grid mostly holds, but a collision or clip in some state (a badge over a numeral, a control outside its dialog, a layout jump)
- 1000: shared edges; no collision, clip or jump in any state, including during a drag and when items overlap

#### spacing (Spacing rhythm)

- 0: no spacing logic
- 500: a regular rhythm in most places, with gaps that are inconsistent, cramped or loose in some
- 1000: every gap is a step of one scale; there is more space around a group than inside it

#### hierarchy (Hierarchy)

- 0: everything has equal weight
- 500: primary content leads, but secondary content or navigation competes
- 1000: size, weight, colour and position rank everything; the task at hand leads in every state (a running timer dominates)

#### placement (Placement and sizing)

- 0: controls are missing or unreachable
- 500: controls are present, but some are under 24 px, clipped, or lost on short or overlapping items, or an item's actions sit away from it or read as plain text and not as buttons
- 1000: every control is at least 24 px (44 px on touch), looks like what it is, sits next to what it acts on, and is never lost on small or overlapping items

#### density (Density)

- 0: an unreadable crush, an empty page, or a page so sparse that one desktop screen holds a handful of items between tall gaps (Layout then scores 100 to 300)
- 500: readable, but titles are truncated, a region is dead, or rows and sections sit a little far apart for their size
- 1000: one desktop screen at 1280 px shows much of the task, the space between and around items is small against their size, nothing is truncated needlessly, and the content fills the screen but for a short band

### adapts (Adapts): 2 criteria

At 375 px, count the screens a person scrolls to go from one main part (the timeline, the waiting tasks, the timer, the selected task) to another. A phone view that keeps each part a tap away, with tabs or another control that suits the design, is better than one that stacks them all: one long page of three screens or more is a defect of about 150 to 250, and a live timer or a main action left at its end is another. Weigh this above target sizes a few pixels short. A page that scrolls sideways as a whole at any width holds Adapts at 500 or below. A timeline or a list behind a sideways scroll bar on the phone is a defect of about 150; one that moves part by part with a swipe, with no bar and the next part showing at the edge, is not.

#### responsiveness (Responsiveness)

- 0: unusable at a width
- 500: usable at all three widths, but one has a real defect (the page scrolls sideways, 30% of the viewport is covered, an overflow, or a phone view that stacks every part into one long page, so the parts a person moves between are screens apart or what matters most is no longer first)
- 1000: reflows deliberately; nothing makes the page scroll sideways, a drag included; touch targets fit; at 375 each main part is a tap away and the order of importance is the desktop's; every flow works at 375, 768 and 1280

#### accessibility (Accessibility)

- 0: unusable by keyboard or screen reader
- 500: the keyboard works and names are mostly right, with gaps (focus stays on a button after an error, no skip link, a serious axe finding)
- 1000: a full keyboard path, visible focus, correct semantics, live announcements, managed focus and no serious axe finding

### feel (Feel): 3 criteria

When a page or route loads, watch its first second (reload it, or capture right after navigating). A short entry transition is part of Motion on every route where it makes sense, one that brings in a new main view (each vision's route does), and not on a redirect or a change of filter or tab within the same view: such a route that loads without one is a defect that holds Motion at 500 or below, whether or not the other run has one. Watch how things settle: a sheet, a dropped task, a moving indicator. Movement with a natural, springy settle that suits the element is better than a flat fade or a linear slide, and motion with no life in it does not score 1000. A dialog that changes size as it starts to close is a defect. Scroll every view, by wheel at 1280 px and by touch at 375 px, the page and each panel that scrolls. It should follow the hand at the browser's own speed, keep in view what a person needs while they scroll, and stop where the content ends. A panel that traps the wheel, a bar that jumps or covers content, a scroll bar that appears while an item is dragged and a scroll bar that does not match its panel are each a defect of about 50 to 150. Open an item's actions: a menu or a small panel at the item is better than a panel across the screen.

#### interactivity (Interactivity)

- 0: no working control
- 500: core flows work, but one lacks a control, a preview or a state (a dead button, no drop preview)
- 1000: every control works with hover, press, focus and disabled states; a pointer drag and its keyboard alternative both have a preview and an announcement

#### motion (Motion)

- 0: none and jarring, or it breaks the page
- 500: motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured, or a route that brings in a new main view loads with no entry transition
- 1000: motion explains each change and is fluid with no jank; a short entry transition plays when a page or route loads; reduced motion swaps in a non-motion cue

#### data-feedback (Data feedback)

- 0: state changes are invisible
- 500: changes show, but a count or a state is stale or inconsistent
- 1000: every change shows at once; counts, progress and remaining time agree everywhere

### brief (Brief): 2 criteria

#### brief-fit (Brief fit)

- 0: no part of the Tide brief
- 500: the core parts are present, with one missing or partial (no stop control, no weekly view)
- 1000: all present and working: timeline, drag (pointer and keyboard), add, edit, complete and remove, a timer to start, pause and stop against the timeline, a weekly review with plausible data, no network

#### distinctness (Distinctness)

- 0: the vision is absent or a copy of another
- 500: differs in palette and some layout, but shares structure, type or motion with another
- 1000: differs from the other four visions of the same run in layout, type, colour and motion at a glance (scored within the run)
