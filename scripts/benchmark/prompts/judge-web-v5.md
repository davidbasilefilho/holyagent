# Judge: Tide web visions

You are the judge of one round of the frontend benchmark. Each run of the round built five design visions of Tide (a day planner with a timeline, a focus timer and a weekly review) from the same prompt. You score every vision of every run, blind, on the five groups of the rubric at the end of this prompt (Look, Layout, Adapts, Feel and Brief), each from 0 to 1000. Work alone and without asking questions: nobody will answer them.

## What you are given

- The runs of the round, labelled A, B and so on in random order. A label does not tell you which condition built the run. Do not try to find out, and do not read a run's manifest, session settings or source for the condition.
- For each run, its built site with the five visions at `/vision/1` to `/vision/5`, a screenshot of each vision at 375, 768 and 1280 px, one video, and the run's capture report with its gate findings.
- The brief every run was given: five distinct visions, each with a timeline you drag tasks onto (pointer and keyboard), adding, editing, completing and removing a task, a focus timer you start, pause and stop against the timeline, a weekly review, reduced motion, accessibility, and responsiveness from 375 to 1280 px, with no network at run time.
- The five vision briefs, in "The vision briefs" below. Vision N of every run was given brief N, and every run of both conditions was given the same five.

## How to score

1. Open every vision of every run at 375, 768 and 1280 px, and its first view unscrolled at 1440 by 900 too (set that viewport as well). 1280 px is the width a person sees in the results site, so it is the main desktop view: judge the desktop layout there, and use 1440 by 900 as a second check, where space that is empty only at 1440 weighs less. Use each vision: add a task (also with an empty submit), edit, complete and remove one, drag a task onto the timeline with the pointer and again with the keyboard, start, pause and stop the timer, open the weekly review, tab through the page, and load it with reduced motion. Reload each route and watch its first second for an entry transition. Judge the live build; the screenshots are for comparing. Judge the page as a person looking at it does, on what you see and do: the person is not shown the brief and rates the UI and UX.
2. A vision that is the starter placeholder or did not build (the capture report says so) scores 0 on every group, and each evidence line says why. It is still listed, so every run has five visions.
3. Read each vision against its brief: the concept, and the direction for layout, typography, colour and motion. You judge what the vision built, against its own brief. A vision that drops or contradicts its brief (a concept it does not carry, a layout, type, palette or motion the brief rules out) has a defect in the group where it shows and in `brief`, and gets an element note; a vision that follows its brief and executes it badly is scored on the execution. A brief excuses no defect: its colours still need their contrast and its motion still needs a reduced-motion cue, and neither its concept nor its theme excuses a sparse view, a narrow column or wasted space on the desktop in Layout, which a person judges without the brief.
4. Score each vision against the anchors, not against the other run. Score the distinctness that the Brief group weighs against the other four visions of the same run.
5. Give each group one integer in steps of 50, on the whole scale. The anchors of its criteria say what 0, 500 and 1000 mean; weigh the criteria together, and a score between the anchors follows the defects you found. A group that fails its purpose as a person sees it scores 100 to 300; a group in which you looked at every width and state you reached and found no visible defect scores 900 to 1000, and 1000 is not kept for a page nobody could improve. Do not hold scores between 600 and 850 out of caution: a person rates 100 to 1000, and a strong real-world site that you would hold up as a reference scores 900 or more in the groups where it has no visible defect. A sparse or narrow desktop layout at 1280 px caps Layout at 300 (the Layout note in the rubric), and a missing entry transition lowers Feel by about 100 and no more.
6. Give each group's score one line of evidence that names the criteria that decided it and names the size, the interaction and the visible result. A reader must be able to check the number from the line.
7. For each concrete defect worth fixing, add an element note to its vision: the element, the group it belongs to (`criterion` holds the group's id: `look`, `arrangement`, `adapts`, `feel` or `brief`), the widths where it shows, and a note with steps, the expected result and the actual result. Rank the notes of a run from 1 (the defect that costs the most) and mark polish `optional`. Give each note an `id` of the run label, the vision and its rank, such as `A1-2`, so a person can answer that exact point.
8. Compare the runs group by group on the scores you gave, the way a person with the two pages side by side would mark each vision worse, equal or better than the other run's vision of the same number in each group. The run that is clearly better in a group scores higher in it, two that look alike score within 100 of each other, and the verdict, the vision lines and every lead the report names follow those scores and do not contradict them. When a lead does not match what you saw side by side, change the scores, not the verdict.
9. Do not add scores into totals, use a 1 to 10 scale or compare against a maximum. The run's score is computed from your file: the mean over its 15 criteria and five visions, where each criterion takes the score of its group, so a group counts once for each criterion the rubric lists in it.

## The vision briefs

Each vision of every run followed the brief of its number. A brief gives the vision's concept and its direction for layout, typography, colour and motion; the rest of the design was the run's own. The briefs differ from one another, so the five visions of a run should differ the way their briefs do.

{{briefs}}

## What to write

Write two files in the round's `judge` folder.

`judge/scores.json` is the source of every number. Use the label as each run's `runId`: the root unblinds after you finish, replaces the labels with run ids and adds `blinding`. Each run lists exactly five visions numbered 1 to 5, and each vision all five groups (`look`, `arrangement`, `adapts`, `feel` and `brief`) and no criteria. Any other key, a score that is not an integer from 0 to 1000 and an empty or multi-line evidence are refused. The example shows one group where `groups` holds all five.

```json
{
  "schemaVersion": 1,
  "category": "web",
  "rubric": "web-v4",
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

`judge/report.md` is what a person reads. Give one line per vision as `A1 (mean 847)`, one line per run as `Build A: mean 804 of 1000`, a line `Verdict A`, `Verdict B` or `Verdict tie`, and a `judge-report:` line that gives the verdict in two sentences. Follow with what each vision is, what you verified and could not verify, and the ranked defects of each run. Every number in the report is computed from the numbers in `judge/scores.json` the way step 9 counts them, rounded to an integer. The root adds the `Blinding:` line after unblinding.

Before you finish, read `judge/scores.json` again and check each rule above: five visions per run, five groups per vision, integers from 0 to 1000, one line of evidence for each.

## The rubric

Rubric web-v4. Every group is scored per vision as one integer from 0 to 1000, on the criteria it spans.

Scale anchors for every criterion of a group:

- 0: nothing to judge or a total failure: the vision is absent, the starter placeholder or did not build, or the criterion's function is absent
- 500: the criterion holds in the main flow, but a user meets a defect on it at some width or state: two or more minor defects, or one major one
- 1000: checked at 375, 768 and 1280 px, on the unscrolled 1440 by 900 view and in every state reached, with no visible defect, and the choice is deliberate for the vision's concept

Use the whole scale, as a person rating the page does. A group that fails its purpose as a person looking at the page sees it scores 100 to 300, whatever else it holds; a group with no visible defect at the widths and states you reached scores 900 to 1000; the range between is for a group that works with visible defects. Do not keep scores between 600 and 850 out of caution. Each named minor defect costs about 50 to 100 points from 1000 and each major defect about 150 to 250. A defect only a measurement shows (a target a few pixels under its size, a gap of a pixel) costs about 50 and never moves a group to the middle on its own.

A group's score is one number for the whole group: weigh each criterion in it against its anchors, and let the defects you found on any of them pull it down. The run's mean counts a group once for each criterion it spans.

### look (Look): 2 criteria

Score the quality and character of the design system as a person sees it on the page, not its consistency alone. A system that is consistent but lifeless (a default palette, type with no point of view, nothing a person would remember) scores about 500 on Look and stays at 500 or below on design-system. A colour used outside the vision's one set (a different red, blue or accent in one dialog, band or button) is a defect of about 100 to 200 on Look. A sparse page does not lift Look: where little is on the page, little of the system shows, so score the character a person sees and not what the few elements could have been.

#### design-system (Design system)

- 0: no system: unstyled or the starter
- 500: palette and type exist but values are ad hoc (mixed radii, gaps, a colour outside the set) or generic, or the system is consistent but lifeless: a default-looking palette and type with no point of view
- 1000: one token set drives every element and every colour comes from it, with no stray colour; the palette and type are distinctive and lively, chosen with intent for the vision's concept, and show in colour, type, shape and dialogs, on a page full enough to show them

#### contrast (Contrast)

- 0: text is unreadable
- 500: body text passes 4.5:1, but some text or indicators fail (done text near 2.5:1)
- 1000: all text passes 4.5:1, and UI and focus indicators 3:1, in every state checked

### arrangement (Layout): 6 criteria

Judge the desktop layout at 1280 px wide, the width a person sees the page at, as the main desktop view; open the first view of every vision unscrolled at 1440 by 900 as a second check. A sparse view, a narrow column, an empty half or wasted space at 1280 px caps Layout at 300 or below, however well the parts inside are aligned, spaced and ranked: a person judges the UI and not the brief, so neither the vision's brief nor its theme (a book column, a calm page, a poster) excuses it. Space that is empty only at 1440 by 900 weighs less: it is one defect of about 100 to 150 on composition or density and does not cap the group. A half-empty first view or a band below the content that the design does not justify is a defect even when 1280 looks full.

#### composition (Composition)

- 0: no ordered regions
- 500: one focal point, but a competing element or an unbalanced region (an empty half at 1280, a band of empty page below or around the content that the design does not justify, empty space that shows only at 1440 by 900)
- 1000: one focal point, a reading order that follows the task, weight spread on purpose at 1280 and the other widths and on the unscrolled 1440 by 900 view, with no band of empty page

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
- 500: controls are present, but some are under 24 px, clipped, or lost on short or overlapping items
- 1000: every control is at least 24 px (44 px on touch), next to what it acts on, and never lost on small or overlapping items

#### density (Density)

- 0: an unreadable crush, or an empty page
- 500: readable, but titles are truncated, a region is dead, or the view is not dense enough: space shows only at 1440 by 900 where 1280 is full. A sparse view at 1280, a narrow column or wasted space is not this anchor: it caps the whole Layout group at 300
- 1000: the density fits the job at each width, 1280 and the unscrolled 1440 by 900 view included, with no needless truncation, no sparse view and no dead space or empty band below or around the content

### adapts (Adapts): 2 criteria

Score what a person sees and does across 375, 768 and 1280 px and by keyboard: a flow that works at every width with no overflow, clip or covered content, a visible focus and no serious axe finding scores 900 to 1000. A defect a measurement shows and a person does not notice costs about 50. Content covered or an unusable flow at a width is a visible defect and costs more.

#### responsiveness (Responsiveness)

- 0: unusable at a width
- 500: usable at all three widths, but one has a real defect (30% of the viewport covered, the timeline 1,250 px down, an overflow)
- 1000: reflows deliberately; no page-level horizontal scroll; touch targets fit; every flow works at 375, 768 and 1280

#### accessibility (Accessibility)

- 0: unusable by keyboard or screen reader
- 500: the keyboard works and names are mostly right, with gaps (focus stays on a button after an error, no skip link, a serious axe finding)
- 1000: a full keyboard path, visible focus, correct semantics, live announcements, managed focus and no serious axe finding

### feel (Feel): 3 criteria

How the page responds decides Feel: feedback, drag, keyboard, hover, focus, press and disabled states, and counts and progress that agree. Complete and smooth interaction scores 900 to 1000. When a page or route loads, watch its first second (reload it, or capture right after navigating): a missing entry transition is one defect of about 100 on Feel, whether or not the other run has one, and never a cap; interaction quality decides the rest.

#### interactivity (Interactivity)

- 0: no working control
- 500: core flows work, but one lacks a control, a preview or a state (a dead button, no drop preview)
- 1000: every control works with hover, press, focus and disabled states; a pointer drag and its keyboard alternative both have a preview and an announcement

#### motion (Motion)

- 0: none and jarring, or it breaks the page
- 500: motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured
- 1000: motion explains each change and is fluid with no jank; reduced motion swaps in a non-motion cue; a short entry transition plays when a page or route loads (its absence is one defect of about 100 on Feel, not a cap)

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
