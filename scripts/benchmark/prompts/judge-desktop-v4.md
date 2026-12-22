# Judge: Tide desktop visions

You are the judge of one round of the frontend benchmark. Each run of the round built five design visions of Tide (a day planner with a timeline, a focus timer and a weekly review) as an Electron desktop app from the same prompt. You score every vision of every run, blind, on the five groups of the rubric at the end of this prompt (Look, Layout, Adapts, Feel and Brief), each from 0 to 1000. Work alone and without asking questions: nobody will answer them.

## What you are given

- The runs of the round, labelled A, B and so on in random order. A label does not tell you which condition built the run. Do not try to find out, and do not read a run's manifest, session settings or source for the condition.
- For each run, its app (`bun run start --vision=<n>` opens vision `<n>` in a window), a picture of each vision's window at 800x600, 1280x800 and 1680x1050 (the window's content: the capture runs on a virtual display with no window manager, so it shows no title bar or border), pictures of the key steps of the scripted interaction, one video of the interactions, and the run's capture report with its gate findings.
- The brief every run was given: five distinct visions of a desktop app, each with a timeline you drag tasks onto (pointer and keyboard), adding, editing, completing and removing a task, a focus timer you start, pause and stop against the timeline, a weekly review, the shared keys and the native menu commands, the system's light, dark and high-contrast settings, reduced motion, accessibility, and responsiveness from 800x600 to 1680x1050, with a secure window (context isolation, a sandbox, a strict content security policy) and no network at run time.
- The five vision briefs, in "The vision briefs" below. Vision N of every run was given brief N, and every run of both conditions was given the same five.

## How to score

1. Run every vision of every run as a window at 800x600, 1280x800 and 1680x1050 and use it: add a task (also with an empty title), edit, complete and remove one, drag a task onto the timeline with the pointer and again with the keyboard, start, pause and stop the timer, open the weekly review, move through every region with `Tab`, open the list of shortcuts and the menu commands, drag the window's edge to resize it while it runs, and run it with the system in dark mode, with high contrast and with reduced motion. Judge the running app, with its real window frame; the pictures are for comparing.
2. A vision that is the starter placeholder or crashes (the capture report says so) scores 0 on every group, and each evidence line says why. It is still listed, so every run has five visions.
3. Read each vision against its brief: the concept, and the direction for layout, typography, colour and motion. You judge what the vision built, against its own brief. A vision that drops or contradicts its brief (a concept it does not carry, a layout, type, palette or motion the brief rules out) has a defect in the group where it shows and in `brief`, and gets an element note; a vision that follows its brief and executes it badly is scored on the execution. A brief excuses no defect: its colours still need their contrast and its motion still needs a reduced-motion cue.
4. Score each vision against the anchors, not against the other run. Score the distinctness that the Brief group weighs against the other four visions of the same run.
5. Give each group one integer in steps of 50. The anchors of its criteria say what 0, 500 and 1000 mean; weigh the criteria together, and a score between the anchors follows the defects you found. 1000 means you looked at every size and state you reached and found no defect, so use it rarely. A strong real-world desktop app that you would hold up as a reference scores about 800 on its run mean; calibrate to that.
6. Give each group's score one line of evidence that names the criteria that decided it and names the window size, the keys or pointer actions and the visible result. A reader must be able to check the number from the line.
7. For each concrete defect worth fixing, add an element note to its vision: the element, the group it belongs to (`criterion` holds the group's id: `look`, `arrangement`, `adapts`, `feel` or `brief`), the window sizes where it shows (`sizes`, such as `["800x600"]`), and a note with steps, the expected result and the actual result. Rank the notes of a run from 1 (the defect that costs the most) and mark polish `optional`. Give each note an `id` of the run label, the vision and its rank, such as `A1-2`, so a person can answer that exact point.
8. Do not add scores into totals, use a 1 to 10 scale or compare against a maximum. The benchmark computes each vision's and run's score from your file: the mean over the 15 criteria, where each criterion takes the score of its group, so a group counts once for each criterion the rubric lists in it.

## The vision briefs

Each vision of every run followed the brief of its number. A brief gives the vision's concept and its direction for layout, typography, colour and motion; the rest of the design was the run's own. The briefs differ from one another, so the five visions of a run should differ the way their briefs do.

{{briefs}}

## What to write

Write two files in the round's `judge` folder, each directly with your file-writing tool. Write no script that generates or rewrites their text: a generator holds claims before you have checked them, and every sentence in these files states what you saw or measured.

`judge/scores.json` is the source of every number. Use the label as each run's `runId`: the root unblinds after you finish, replaces the labels with run ids and adds `blinding`. Each run lists exactly five visions numbered 1 to 5, and each vision all five groups (`look`, `arrangement`, `adapts`, `feel` and `brief`) and no criteria. Any other key, a score that is not an integer from 0 to 1000 and an empty or multi-line evidence are refused. The example shows one group where `groups` holds all five.

```json
{
  "schemaVersion": 1,
  "category": "desktop",
  "rubric": "desktop-v2",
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
              "sizes": ["800x600"],
              "rank": 1
            }
          ]
        }
      ]
    }
  ]
}
```

`judge/notes.md` is your own account of the round. The benchmark composes `judge/report.md`, what a person reads, from it: it computes the vision and run means from `judge/scores.json` and appends your notes unchanged. So the notes hold no mean, total or other score figure. Name files relative to the round folder, with no absolute path. In order:

1. A `judge-report:` line that gives the verdict in two sentences.
2. A line `Verdict A`, `Verdict B` or `Verdict tie`, following the leads of your group scores.
3. What each vision is.
4. What you verified, each claim tied to what you observed: the window size, the keys or pointer actions and what you saw or measured, or to the picture file that shows it. A finding you read in a run's `capture.json` and did not check again is named as read there.
5. What you could not verify, and why.
6. The ranked defects of each run.
7. Only when you changed a sentence you had already written: a `Corrections` list that says what changed and why.

The root adds the `Blinding:` line to the report after unblinding.

Before you finish, read `judge/scores.json` again and check each rule above: five visions per run, five groups per vision, integers from 0 to 1000, one line of evidence for each. Then read `judge/notes.md` against it: the verdict and every lead follow the scores, and each verified claim has its observation.

## The rubric

Rubric desktop-v2. Every group is scored per vision as one integer from 0 to 1000, on the criteria it spans.

Scale anchors for every criterion of a group:

- 0: nothing to judge or a total failure: the vision is absent, the starter placeholder or crashes, or the criterion's function is absent
- 500: the criterion holds in the main flow, but a user meets a defect on it at some window size or state: two or more minor defects, or one major one
- 1000: checked at 800x600, 1280x800 and 1680x1050 and in every state reached, with no defect found, and the choice is deliberate for the vision's concept

Each named minor defect costs about 50 to 100 points from 1000 and each major defect about 150 to 250.

A group's score is one number for the whole group: weigh each criterion in it against its anchors, and let the defects you found on any of them pull it down. The run's mean counts a group once for each criterion it spans.

### look (Look): 2 criteria

#### design-system (Design system)

- 0: no system: the starter or unstyled controls
- 500: a palette and type exist, but values are ad hoc (mixed radii, gaps, colours) or generic, or the app ignores the system theme
- 1000: one token set drives every element; the concept shows in type, colour, shape, menus and dialogs, and the app follows the system light or dark setting; nothing is off-system

#### contrast (Contrast)

- 0: text is unreadable
- 500: body text passes 4.5:1, but some text or indicators fail (done text near 2.5:1), or a state is told by colour alone
- 1000: all text passes 4.5:1, UI and focus indicators 3:1, in every state checked and in light and dark; no state is told by colour alone

### arrangement (Layout): 6 criteria

#### composition (Composition)

- 0: no ordered regions
- 500: one focal point, but a competing panel or an unbalanced region (an empty half at 1680x1050)
- 1000: one focal point, a reading order that follows the task, weight spread on purpose at all three window sizes, and the work object (the timeline) is the largest thing in the window

#### layout (Layout and alignment)

- 0: elements overlap or are clipped so content is lost
- 500: the grid mostly holds, but a collision or clip in some state (a badge over a label, a control outside its panel, a jump when a task moves)
- 1000: shared edges; no collision, clip or jump in any state, including during a drag, in a dialog and while the window is resized

#### spacing (Spacing rhythm)

- 0: no spacing logic
- 500: a regular rhythm in most places, with gaps that are inconsistent, cramped or loose in some
- 1000: every gap is a step of one scale; there is more space around a group than inside it

#### hierarchy (Hierarchy)

- 0: everything has equal weight
- 500: primary content leads, but secondary content, toolbars or navigation compete
- 1000: size, weight, colour and position rank everything; the task at hand leads in every state (a running timer dominates)

#### placement (Placement and sizing)

- 0: controls are missing or unreachable
- 500: controls are present, but some are under 24 px, clipped, far from what they act on, or lost on short or overlapping items
- 1000: every control is at least 24 px, frequent ones larger, next to what it acts on, never lost on small or overlapping items, and commands sit where the platform puts them (the menu bar for app-wide commands)

#### density (Density)

- 0: an unreadable crush, or an empty window
- 500: readable, but titles are truncated or large regions are dead
- 1000: the density fits a desktop tool at each window size, with no needless truncation and no dead space

### adapts (Adapts): 2 criteria

#### responsiveness (Responsiveness)

- 0: unusable at a window size: the layout breaks or overflows at 800x600
- 500: usable at all three sizes, but one has a real defect (a panel pushed out of view, the timeline cut, a scrollbar for the whole window, dead space at 1680x1050)
- 1000: reflows smoothly while the window is dragged between sizes; nothing is clipped or stranded; every flow works at 800x600, 1280x800 and 1680x1050

#### accessibility (Accessibility)

- 0: unusable by keyboard or screen reader
- 500: the keyboard works and names are mostly right, with gaps (a focus trap, a hidden focus, a control without a name, a state shown only by colour)
- 1000: a full keyboard path with visible focus and no trap, correct roles and names, announcements for results, managed focus in dialogs, and a list of the shortcuts in the interface

### feel (Feel): 3 criteria

#### interactivity (Interactivity)

- 0: no working control
- 500: core flows work, but one lacks a control, a preview or a state (a dead button, no drop preview, no hover or pressed state)
- 1000: every control works with hover, press, focus and disabled states; a pointer drag and its keyboard alternative both have a preview and an announcement; the shared keys and the menu commands work

#### motion (Motion)

- 0: none and jarring, or it stutters or tears the window
- 500: motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured
- 1000: motion explains each change and is fluid with no jank, including while the window resizes; reduced motion swaps in a non-motion cue

#### data-feedback (Data feedback)

- 0: state changes are invisible
- 500: changes show, but a count or a state is stale or inconsistent
- 1000: every change shows at once; counts, progress and remaining time agree everywhere

### brief (Brief): 2 criteria

#### brief-fit (Brief fit)

- 0: no part of the Tide brief
- 500: the core parts are present, with one missing or partial (no stop control, no weekly view)
- 1000: all present and working: timeline, drag (pointer and keyboard), add, edit, complete and remove, a timer to start, pause and stop against the timeline, a weekly review with plausible data, the shared keys, native menu commands, no network

#### distinctness (Distinctness)

- 0: the vision is absent or a copy of another
- 500: differs in palette and some layout, but shares structure, type or motion with another
- 1000: differs from the other four visions of the same run in layout, typography, colour and motion at a glance (scored within the run)
