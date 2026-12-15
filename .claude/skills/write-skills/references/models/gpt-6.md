# GPT-6 (gpt-6): writing skills

Models: GPT-6 Astra, GPT-6.1 Sol, GPT-6.1 Terra, GPT-6 Luna. Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/gpt-6/guide.md`) is the authority for translating requirements; labels in brackets are its points (O#). "(inference)" marks what no page states.

Sources:

- G6P OpenAI "Using GPT-6", section "Prompting best practices": https://developers.openai.com/api/docs/guides/latest-model/gpt-6-astra (guide label P1; the URL without `/gpt-6-astra` now serves the GPT-6.3 page)
- BLOG OpenAI, Eric Provencher, "Rethinking skills and prompts for GPT-6 Astra": https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra (guide label P2; the fetched text carries no date)
- PG OpenAI "A practical guide to building with GPT-6", "Adjust your prompts and skills": https://openai.com/index/practical-guide-building-gpt-6/ (guide label P3)

OpenAI offers its prompts as "a starting point across the GPT-6 model family" observed on Astra, to be evaluated on the model and workload in use (G6P). For Terra, Luna and Sol the points below apply by extension (inference).

## Description and structure

- Make a description as short as it can be while saying when to use the skill: "Use when adding or changing a migration, or reviewing its rollout", not "Use when working with databases, queries, models, or persistence", which loads the skill for everything near the topic. Codex shortens descriptions to fit when many skills load, so the model sees less of each, and contradictory or over-emphatic ones load skills that do not help (BLOG "Better skills"; O16).
- The root document is a minimal router that points to supporting documents and scripts, so the model reads only what the task needs (BLOG "Better skills"; PG "Create better skills"; O16).
- State the outcome and the boundaries, not an itinerary: "overly specific guidance can now hinder results where it previously helped". Guidance that helps Sol or Luna may overconstrain Astra, and smaller models may need more scaffolding (BLOG "Better skills"; PG "Give the model a clear assignment"; O1, O2). Write for the smallest model that will read the skill and check whether Astra does worse (inference).

## Behavior

- Replace "always ask" rules with decision boundaries: what the model decides, what it settles by looking, and what stays with the user and why. Astra "will not perform tasks unless it knows it is safe", so strong ask-first language written for an earlier model "could take it too seriously and may stop work where you'd actually be happy for it to continue". Give explicit permission for a safe routine workflow, such as local tests on disposable fixtures (BLOG "Decision boundaries", "Up-to-date AGENTS.md"; O3, O15).
- For deploys, merges, external writes and publishing, finish the authorized work first so that approval is the last step on a concrete result; leave out unsolicited warnings, disclaimers and approval flows written for a hypothetical risk (G6P "Initiative and follow-through"; O6).
- Define done in the skill: implement, run, inspect and fix failures. A "stop for review after the first implementation" step pulls the model to an early stop, so keep it only where the review is a decision you need to make (BLOG "Persistence"; O7).
- Skills and `AGENTS.md` steer Astra more than earlier models: it "can be more sensitive" to them, and unclear or conflicting guidance can make it pause. State that the user's instruction outranks the skill, and audit the skill for guidance that conflicts with the root text (G6P "Instruction following"; O8).
- Drop "always test" and "read X, Y and Z before every edit": Astra tests and reads what it needs. Point to a document with the condition for it ("database.md for schema changes") (BLOG "Up-to-date AGENTS.md"; O15). Astra over-tests small tasks, so a coding skill scopes the check to the change (G6P "Testing and verification"; O14).
- Astra "may delegate less often than desired": a skill says when parallel work pays instead of assuming it (G6P "Subagent delegation"; O18).
- Astra defaults to lists, tables and Markdown. A skill that wants prose says so, with lists only for parallel or sequential items, and states the shape of the report: what changed, what was checked, what needs attention (G6P "Personality and writing style"; PG "Define the output you need"; O9, O12).

## Visual skills

- GPT-built pages ship cramped or misaligned spacing: a maintainer's observation of pages a GPT model built, not an OpenAI statement. A visual skill for this family names the spacing checks (one scale, padding inside every container, a gap around every block) and has the worker measure them on the final captures (guide M1, O26; inference).

## Gaps

- No page carries Luna or Terra prompting guidance, and none says what changed in prompting from GPT-6 to GPT-6.1.
- No page covers skills beyond BLOG and PG; the rest of this file is the GPT-6 prompting page applied to skill text (inference).
- Every behavior point was observed on Astra and needs an evaluation on the model in use.
