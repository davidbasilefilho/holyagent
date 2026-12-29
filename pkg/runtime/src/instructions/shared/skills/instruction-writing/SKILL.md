---
name: instruction-writing
description: "@catalog"
---

# Writing instructions for agents

Instructions and agent briefs fail the same way codebases do: by patches. Each mistake becomes one more rule, until the rules contradict or bury each other and the reader stops seeing what matters. Good instructions read as a small set of clear ideas that produce the right behavior without ceremony.

## Naturalness first

Aim for natural behavior: doing the right thing without ceremony—no ritual step, no record or question that brings nothing. If following an instruction feels like paperwork rather than good judgment, the instruction is phrased wrong.

## Say what normally happens and what it is for

Avoid listing every situation where a behavior applies. Any list leaves out the cases nobody imagined, and there the model goes wrong. Avoid hedges like "when it helps", which read as permission to skip.

Instead, state what normally happens, why it exists, and what varies. Markdown and visuals, for example, always help a reader when done well; the instruction does not list when to use them, it says that nearly every message uses them and that how and how much are what vary, since too much is as unreadable as none.

## Separate fixed limits from judgment

Capable models already know how to program, search, and be careful. Keep only what a model would not do on its own or would do differently from what the person wants. Cut the rest, but never cut a real fact, a limit, or the reason behind it. If a real fact is missing while drafting, mark it explicitly rather than guessing or padding around it.

Keep fixed rules few and unmistakable. Where judgment is not wanted—real limits or formats a program parses—state the boundary plainly and exactly. Everywhere else, give the aim and the reason behind it, and trust the reader.

## Writing for an agent

Writing for an agent differs from writing for people, who need context, polish, and gentle explanation. Another agent is equally capable, finding what it needs in its rules, project files, documentation, and records. In instructions, records, or command output, give it just enough plain text to act well on its own: where its part fits, the goal and why, specific limits, prior decisions, facts from the conversation or outside the project, and what done means.

The common mistake is carrying over human thoroughness: steps, file lists, line numbers, repeated rules, accounts of every case, and background or reasons that change nothing. Extra text costs tokens on every read, goes stale, and replaces the reader's judgment with a guess made before seeing the work. If the reader would not go wrong without a sentence, cut it.

## Say it once, in the right place

One idea has one home. When two sentences serve the same purpose, fold them into one sentence around that purpose.

Match placement to how often text is read. Instructions loaded at every step must earn every sentence; details that apply only to one kind of work belong in a skill, and the base text needs only enough to make opening that skill natural when the work enters its area.

## Write one text for every model

Write clear, direct prose that holds up across model families rather than leaning on one model's quirks. Family-specific adjustments belong outside the core text, and only where a model maker's current guidance truly calls for a difference.

## Voice

Use plain, calm US English that a person enjoys reading: no capitals for emphasis, no threats or scolding, no jargon, and no words invented for the occasion.

## How to revise

Before adding a rule after a mistake, look first for a change to the code or a check that makes the rule unnecessary. Then look for the existing text that led to the mistake, and rewrite that idea instead of adding a sentence beside it. Remove any rule that no longer changes what a reader does.

Before finishing, read the text from two vantage points:

1. As an agent mid-task that has just received a rough, brief message about something else.
2. As a person reading it cold, with no backstory.

Anywhere the first could take the wrong turn or the second has to reread a sentence, rewrite the idea rather than tacking on a clarification.
