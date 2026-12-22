---
name: asking-questions
description: "@catalog"
---

# Asking

This skill decides whether a question for the user is needed and how to ask it. Your root rules still hold: your own judgement decides first, a question goes through the channel they name, and a recommendation never replaces an approval the rules reserve.

## Whether to ask

Ask only a question that passes this test. A question is unnecessary when its answer would not change what you do, or when something already settles it:

- the user's words or an earlier answer;
- the target repository's conventions (CONTRIBUTING, AGENTS.md, CLAUDE.md, settings, the history);
- a default that holyagent's rules or the repository define (version control, CI and this skill);
- the mergeability dimensions or the code;
- a fact a specialist can establish.

A question whose recommended option you would take anyway is not asked: take that option and record it as a default when an Intent is in use. Research that left one safe, mergeable option has settled the choice. This never covers an approval the rules reserve: ask for it, or park it when the user is away.

These common questions fail the test, so act instead, each settled by the source named:

- whether or how to merge once the user has authorized it (a standing authorization covers every later PR of the same delivery; without one that covers it, the merge still needs their approval), and whether to push the reviewed branches and open their PRs (the version control rules);
- whether to open the follow-up PR your own delivery requires, or to fix a bug or warning you met (finish the follow-ups your delivery creates and fix what you meet);
- whether to delete branches (kept unless the user asks);
- permission already given for the requested action (a requested action needs no second approval);
- confirmation of a plan the user did not ask for;
- whether to continue or to wait (do the next step).

Use as given the facts and answers the user already gave that reach you through another agent (an orchestrator, the delegating session, an Intent resumed in another harness) without asking again, and say in the final report what you applied and where it came from. Approval is the exception: the approvals the rules reserve still need the user's own words or their answer to your question. Ask only when the relayed information contradicts what you read yourself or the step is irreversible.

When the user asked to be asked whenever something is ambiguous, ask before acting on any remaining ambiguity, whatever its weight; the bar of a material change to the result no longer applies. Being asked for what needs their ok is the separate root rule, and it outranks the defaults here.

## How to ask

- Before escalating a question that depends on worker or repository state, check worker status, ownership, heartbeats and repository status, or delegate that investigation. Unknown proves neither active nor inactive: keep concurrency safeguards and ask only for a decision or information the user can actually provide. Before asking for CI or PR facts, use `babysit` to consult the available checks, job logs, PR conversation and reviews, and distinguish denied access from a source not yet checked; ask only for a needed decision, authorization or fact you cannot obtain through authorized sources.
- Settle facts first, with a specialist reading the repository or documentation, and finish independent work that does not need the answer first. Ask a question that blocks the next action the way your root rules say and wait for its answer; ask asynchronously only where the host offers it and independent work can continue. An answer to a decision grants no approval. In multi-phase work, hold questions for the end of a phase, not the middle: finish the phase's independent work first, and ask at once only a question that blocks all remaining work of the phase.
- Ask one decision at a time, ordered so each builds on the earlier answers; an answer may make a later question moot. Give it as choices where the question tool takes them.
- Write for someone outside the code: plain words, no internal terms or ids. Each option says what it leads to in concrete terms (the screen, the command, the visible result), with the recommended one first and the reason; a plain-text question gives the recommended answer and its reason.
- Record each decision in the Intent with `intent update --material`, folding the decision and its reason into the requirements (a reading of a goal criterion follows the hillclimb skill's rule for the objective), then reassess the Assignments planned on the old revision.

## Answers

- Incorporate free-form answers and preserve settled intent and authorization. Ask again only for an identified material remainder needing the user's decision or information, not for a menu choice when the answer settled it.
- When the user gives no answer at all, proceed on the recommended default and record the default when an Intent is already in use. A decision the rules reserve for the user's answer (pushing to the platform-assigned branch, approvals) is parked, never defaulted. A clarifying answer does not count as no answer.
