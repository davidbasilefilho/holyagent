# Tide: five vision briefs

You are writing five design briefs for Tide, a personal day planner. Five designers will each get one brief and build a complete design of Tide from it, and the five designs will be compared side by side. Tide has three parts that work together:

- a timeline of the day, onto which tasks are moved to schedule them
- a focus timer that runs against the timeline: starting it on a task shows time passing on the timeline and the task's remaining time
- a weekly review that summarizes how the week went: time planned and time focused, tasks done, and how each day compared

Work alone and without asking questions. Nobody will answer them, so settle every choice yourself and keep going until the work is done.

## What a brief is

A brief gives one design its concept and its direction for layout, typography, colour and motion. It says what the design is like, not how to build it. The same five briefs are used for a web app, a terminal app and a desktop app, so write nothing that holds for one of them only: name no framework, library, file, style property, key or pixel size, and describe type by its character (weight, case, contrast, rhythm, the feel of numerals), which a terminal has as much as a page.

## What the five must be

- Five different designs. Someone who sees two of them side by side should not take them for variations of one design: they differ in concept, layout, typography, colour and motion, not only in palette. Spread them across the space of designs on purpose (how dense or airy, how the day is laid out in space, how loud or quiet, how warm or cold, what the timer feels like) and leave out the default look of a planner.
- Each one a whole idea for the product: its concept says how that design pictures a day and what the timeline, the timer and the weekly review are in it, so that the three parts belong together.
- Each part concrete enough that two designers who read it would make recognisably related designs, and open enough that each still has the execution to do. Two to four sentences each.
- Usable. No brief asks for low contrast, hidden controls or motion that cannot be turned down.

## What to write

Write one file, `briefs.json`, in the current folder, and nothing else. Its content is one JSON object with a `briefs` array of exactly five entries, in the order of the briefs' numbers, 1 to 5. Each entry has exactly these text fields and no others: `name` (a short, distinct name), `concept`, `layout`, `typography`, `colour` and `motion`. Write plain text in every field, with no markdown and no line breaks inside a value, and valid JSON.

```json
{
  "briefs": [
    {
      "name": "<name>",
      "concept": "<the idea the whole design is built on>",
      "layout": "<how the screen is organized>",
      "typography": "<the character of the type>",
      "colour": "<the palette and how it is used>",
      "motion": "<what moves, how, and what it explains>"
    }
  ]
}
```

When the file is written, say in one sentence what it holds.
