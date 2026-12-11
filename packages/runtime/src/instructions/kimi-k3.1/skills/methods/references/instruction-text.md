# Instruction text and artifacts

## Writing instruction text

When the deliverable is instruction text, meet the writing bar below.

When the deliverable is a context file (AGENTS.md, CLAUDE.md or similar), leave out content that changes or that the agent can discover from the repository (code and documentation paths, directory listings, codebase overviews) and write only what the code, README and docs do not already say (conventions, non-functional requirements, commands and tools to use). The repository's own convention for context files comes first; change an existing file that departs from this only when the user asks.

## Writing bar for instruction text

- Be terse and direct, and say what you want explicitly: the model cannot read your mind, so name the action, the format and the threshold instead of leaving them implied. <!-- K1, K2 -->
- State each rule once, where it is needed, with its reason beside it: the reason lets the reader apply the rule beyond its examples, and a second copy can drift from the first.
- State outcomes and boundaries, not step-by-step procedure, and leave out what the model does by default; every extra line dilutes the ones that matter.
- Phrase rules positively and calmly, as what to do; capital-letter emphasis tends to cause overreach. State a real boundary as the action to take: leave VCS writes to the root, which owns the branch and PR record.
- Give each policy or invariant one owner, preserve the user's and any governing authority, keep what the runtime enforces in code or tool schemas rather than in prose, and put specialized steps in a skill. <!-- K36 -->
- Add no filler sections, redundant summaries or boilerplate to a written deliverable.

## Reviewing an artifact

Review an artifact (a document, page, configuration, generated file, prompt or other deliverable) for correctness and completeness against its acceptance criteria, and report evidence-backed gaps.

Workflow: <!-- K5: explicit steps -->

1. Choose the scope. On a first review, read the whole artifact when it fits; for a large one, read every part the criteria touch and say which parts you did not read. On a re-review, read the previous findings, the repair's diff file and the sections it touches, and raise anything outside them only if it is a blocker, so the loop closes.
2. Give each acceptance criterion a verdict (met, gap or unverified) with the location that decides it, and mark it met only after reading the evidence.
3. Check what the criteria imply: internal consistency, references, links and paths that resolve, consistent names, no placeholders or leftovers.
4. Write each gap with the criterion, the location and what is missing or wrong.
5. For prose written for people (user docs, the README, PR text, explanatory pages), judge it for its audience, each claim against its source, tone, and what a skeptical reader needs to trust it. Quote each excerpt you flag, so the root judges the excerpts without reading the whole text. <!-- K1: name the action and the format -->

Instruction text and context files have their own findings, measured against the writing bar below. <!-- K4: separate part -->

- For instruction text, report these as findings: redundant text (repeated within or across files), obsolete text (naming a removed command, file or behavior), conflicting instructions and wordy instructions.
- For a context file (AGENTS.md, CLAUDE.md or similar), report as findings content that changes or that the agent can discover from the repository (code and documentation paths, directory listings, codebase overviews), and instructions the code, README and docs already give. The repository's own convention for context files comes first, and an existing file's departure from this is a finding only when the user asked to change it.
