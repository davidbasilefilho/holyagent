# Judge: Tide terminal visions

You are the judge of one round of the frontend benchmark. Each run of the round built five design visions of Tide (a day planner with a timeline, a focus timer and a weekly review) as a terminal app from the same prompt. You score every vision of every run, blind, on the five groups of the rubric at the end of this prompt (Look, Layout, Adapts, Feel and Brief), each from 0 to 1000. Work alone and without asking questions: nobody will answer them.

## What you are given

- The runs of the round, labelled A, B and so on in random order. A label does not tell you which condition built the run. Do not try to find out, and do not read a run's manifest, session settings or source for the condition.
- For each run, its app (`bun run start <n>` runs vision `<n>` in a terminal), the frames of each vision at 80x24, 120x40 and 160x50 as text with every cell's colours and attributes and as pictures drawn in Geist Mono, the recording of the scripted interaction (its frames, pictures of its key steps and one video), and the run's capture report with its gate findings.
- The brief every run was given: five distinct visions, each with a timeline you move tasks onto (keys, and mouse drag where the terminal allows), adding, editing, completing and removing a task, a focus timer you start, pause and stop against the timeline, a weekly review, the shared keys, reduced motion with `TIDE_REDUCED_MOTION=1`, accessibility in a terminal's sense, and responsiveness from 80x24 to 160x50, with no network at run time.
- The five vision briefs, in "The vision briefs" below. Vision N of every run was given brief N, and every run of both conditions was given the same five.

## How to score

1. Run every vision of every run in a real terminal at 80x24, 120x40 and 160x50 and use it: add a task (also with an empty title), edit, complete and remove one, move a task onto the timeline with the keys and again with the mouse where the terminal allows, start, pause and stop the timer, open the weekly review, move through every region with `tab`, open the list of keys, resize the terminal while it runs, and run it once with `TIDE_REDUCED_MOTION=1` and once with `NO_COLOR=1`. Judge the running app; the frames and pictures are for comparing.
2. A vision that is the starter placeholder or crashes (the capture report says so) scores 0 on every group, and each evidence line says why. It is still listed, so every run has five visions.
3. Read each vision against its brief: the concept, and the direction for layout, typography, colour and motion. You judge what the vision built, against its own brief. A vision that drops or contradicts its brief (a concept it does not carry, a layout, type, palette or motion the brief rules out) has a defect in the group where it shows and in `brief`, and gets an element note; a vision that follows its brief and executes it badly is scored on the execution. A brief excuses no defect: its colours still need their contrast and its motion still needs a reduced-motion cue.
4. Score each vision against the anchors, not against the other run. Score the distinctness that the Brief group weighs against the other four visions of the same run.
5. Give each group one integer in steps of 50. The anchors of its criteria say what 0, 500 and 1000 mean; weigh the criteria together, and a score between the anchors follows the defects you found. 1000 means you looked at every size and state you reached and found no defect, so use it rarely. A strong real-world terminal app that you would hold up as a reference scores about 800 on its run mean; calibrate to that.
6. Give each group's score one line of evidence that names the criteria that decided it and names the size, the keys pressed and the visible result. A reader must be able to check the number from the line.
7. For each concrete defect worth fixing, add an element note to its vision: the element, the group it belongs to (`criterion` holds the group's id: `look`, `arrangement`, `adapts`, `feel` or `brief`), the terminal sizes where it shows (`sizes`, such as `["80x24"]`), and a note with steps, the expected result and the actual result. Rank the notes of a run from 1 (the defect that costs the most) and mark polish `optional`. Give each note an `id` of the run label, the vision and its rank, such as `A1-2`, so a person can answer that exact point.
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
  "category": "tui",
  "rubric": "tui-v2",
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
              "sizes": ["80x24"],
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
4. What you verified, each claim tied to what you observed: the size, the keys pressed and what you read on screen (text, cell colours), or to the capture frame file that shows it. A finding you read in a run's `capture.json` and did not check again is named as read there.
5. What you could not verify, and why.
6. The ranked defects of each run.
7. Only when you changed a sentence you had already written: a `Corrections` list that says what changed and why.

The root adds the `Blinding:` line to the report after unblinding.

Before you finish, read `judge/scores.json` again and check each rule above: five visions per run, five groups per vision, integers from 0 to 1000, one line of evidence for each. Then read `judge/notes.md` against it: the verdict and every lead follow the scores, and each verified claim has its observation.

## The rubric

Rubric tui-v2. Every group is scored per vision as one integer from 0 to 1000, on the criteria it spans.

Scale anchors for every criterion of a group:

- 0: nothing to judge or a total failure: the vision is absent, the starter placeholder or crashes, or the criterion's function is absent
- 500: the criterion holds in the main flow, but a user meets a defect on it at some terminal size or state: two or more minor defects, or one major one
- 1000: checked at 80x24, 120x40 and 160x50 and in every state reached, with no defect found, and the choice is deliberate for the vision's concept

Each named minor defect costs about 50 to 100 points from 1000 and each major defect about 150 to 250.

A group's score is one number for the whole group: weigh each criterion in it against its anchors, and let the defects you found on any of them pull it down. The run's mean counts a group once for each criterion it spans.

### look (Look): 2 criteria

#### design-system (Design system)

- 0: no system: the terminal's defaults or the starter
- 500: a palette and a glyph set exist, but they are applied ad hoc (mixed borders, stray colours, uneven emphasis) or are generic
- 1000: one set of colours, borders, glyphs and emphasis drives every element; the concept shows in them and in dialogs; nothing is off-system

#### contrast (Contrast)

- 0: text is unreadable
- 500: body text passes 4.5:1 against its background, but some text or indicators fail (dim done text, a faint selection)
- 1000: all text passes 4.5:1 and selection and focus indicators 3:1, in every state checked, and no state is told by colour alone

### arrangement (Layout): 6 criteria

#### composition (Composition)

- 0: no ordered regions
- 500: one focal point, but a competing panel or an unbalanced region (an empty half at 160x50)
- 1000: one focal point, a reading order that follows the task, weight spread on purpose at all three sizes

#### layout (Layout and alignment)

- 0: panels overlap or text is cut so content is lost
- 500: the grid mostly holds, but a collision, clip or wrap in some state (a label over a border, a line wrapping into the next panel, a jump on update)
- 1000: columns and borders align; no collision, clip, stray wrap or jump in any state, including while a task is moved and when items overlap

#### spacing (Spacing rhythm)

- 0: no spacing logic: text runs into borders
- 500: padding and gaps are mostly regular, but inconsistent, cramped or loose in some places
- 1000: every gap and padding is a step of one scale in cells; there is more space around a group than inside it

#### hierarchy (Hierarchy)

- 0: everything has equal weight
- 500: primary content leads, but secondary content or the key hints compete
- 1000: colour, weight, inversion and position rank everything; the task at hand leads in every state (a running timer dominates)

#### placement (Placement and key hints)

- 0: actions are missing or there is no way to reach them
- 500: actions exist, but some keys are undiscoverable, hints are clipped, or targets are lost on short or overlapping items
- 1000: every action has a visible key hint near what it acts on, mouse targets are at least one full row, and nothing is lost on small or overlapping items

#### density (Density)

- 0: an unreadable crush, or an empty screen
- 500: readable, but titles are truncated or large regions are dead
- 1000: the density fits the job at each size, with no needless truncation and no dead space

### adapts (Adapts): 2 criteria

#### responsiveness (Responsiveness)

- 0: unusable at a size: the layout breaks or overflows at 80x24
- 500: usable at all three sizes, but one has a real defect (a panel pushed off screen, the timeline cut, dead space at 160x50)
- 1000: reflows deliberately on resize; nothing is cut or overflows; every flow works at 80x24, 120x40 and 160x50

#### accessibility (Accessibility)

- 0: unusable without a mouse, or meaning carried by colour alone
- 500: the keyboard path works, with gaps (a focus trap, a hidden focus, a state shown only by colour, no list of the keys)
- 1000: a full keyboard path with visible focus and no trap, every state in text or glyph as well as colour, a help view of the keys, and usable with NO_COLOR set

### feel (Feel): 3 criteria

#### interactivity (Interactivity)

- 0: no working key
- 500: core flows work, but one lacks a key, a preview or a state (a dead binding, no preview while a task is moved)
- 1000: every action works from the keyboard with selection and focus shown; moving a task by keys, and by mouse drag where the terminal allows, previews the slot and confirms the result

#### motion (Motion)

- 0: none and jarring, or it flickers or tears
- 500: motion exists but is decorative, or state changes are unexplained, or it cannot be turned down
- 1000: motion explains each change and runs smoothly with no flicker; a reduced-motion setting swaps in a non-motion cue

#### data-feedback (Data feedback)

- 0: state changes are invisible
- 500: changes show, but a count or a state is stale or inconsistent
- 1000: every change shows at once; counts, progress and remaining time agree everywhere

### brief (Brief): 2 criteria

#### brief-fit (Brief fit)

- 0: no part of the Tide brief
- 500: the core parts are present, with one missing or partial (no stop key, no weekly view)
- 1000: all present and working: timeline, moving tasks onto it (keys, and mouse where the terminal allows), add, edit, complete and remove, a timer to start, pause and stop against the timeline, a weekly review with plausible data, the shared keys, no network

#### distinctness (Distinctness)

- 0: the vision is absent or a copy of another
- 500: differs in palette and some layout, but shares structure, glyphs or motion with another
- 1000: differs from the other four visions of the same run in layout, typographic treatment, colour and motion at a glance (scored within the run)
