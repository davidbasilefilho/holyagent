import { describe, expect, test } from "bun:test"

import { launchProblem, memberCommand, writesFiles } from "@holyagent/core/council/command.ts"
import {
  delegatePrompt,
  MAX_DIFF_CHARS,
  opinePrompt,
  reviewPrompt,
} from "@holyagent/core/council/prompt.ts"
import { CouncilRole } from "@holyagent/core/domain/council.ts"
import type { IntendedLaunch } from "@holyagent/core/domain/route.ts"

import { assignment, intent } from "./fixtures.ts"

const launch = (host: IntendedLaunch["host"]): IntendedLaunch => ({
  host,
  provider: host === "pi" ? "kimi-coding" : host === "codex" ? "openai" : "anthropic",
  model: host === "pi" ? "k3.1-pro" : host === "codex" ? "gpt-6.3-astra" : "opus",
  effort: host === "claude" ? "high" : "xhigh",
  profile: "normal",
})

describe("a member's command line", () => {
  test("Claude Code reviews and opines in plan mode with only the read tools, and delegates in acceptEdits mode", () => {
    for (const role of ["review", "opine"] as const)
      expect(memberCommand(launch("claude"), role, "/work/project")).toEqual({
        program: "claude",
        args: [
          "-p",
          "Do the task given on standard input and answer with its result.",
          "--model",
          "opus",
          "--effort",
          "high",
          "--permission-mode",
          "plan",
          "--tools",
          "Read,Grep,Glob",
          "--no-session-persistence",
          "--safe-mode",
        ],
      })
    const delegate = memberCommand(launch("claude"), "delegate", "/work/member")
    expect(delegate.args).toContain("acceptEdits")
    expect(delegate.args).not.toContain("--tools")
    expect(delegate.args).not.toContain("plan")
  })

  test("Codex reads in its read-only sandbox and delegates in the workspace-write sandbox, in the folder it is given", () => {
    for (const role of ["review", "opine"] as const)
      expect(memberCommand(launch("codex"), role, "/work/project")).toEqual({
        program: "codex",
        args: [
          "exec",
          "--sandbox",
          "read-only",
          "--cd",
          "/work/project",
          "--model",
          "gpt-6.3-astra",
          "-c",
          "model_reasoning_effort=xhigh",
          "--ephemeral",
          "--ignore-user-config",
          "-",
        ],
      })
    expect(memberCommand(launch("codex"), "delegate", "/work/member").args).toEqual([
      "exec",
      "--sandbox",
      "workspace-write",
      "--cd",
      "/work/member",
      "--model",
      "gpt-6.3-astra",
      "-c",
      "model_reasoning_effort=xhigh",
      "--ephemeral",
      "--ignore-user-config",
      "-",
    ])
  })

  test("Pi reads with only the read tools and delegates with its file and shell tools", () => {
    for (const role of ["review", "opine"] as const)
      expect(memberCommand(launch("pi"), role, "/work/project")).toEqual({
        program: "pi",
        args: [
          "--print",
          "--model",
          "kimi-coding/k3.1-pro",
          "--thinking",
          "xhigh",
          "--tools",
          "read,grep,find,ls",
          "--no-extensions",
          "--no-skills",
          "--no-session",
        ],
      })
    expect(memberCommand(launch("pi"), "delegate", "/work/member").args).toContain(
      "read,bash,edit,write,grep,find,ls",
    )
  })

  test("only a delegate writes, and no role of any member uses a mode that skips the harness's permissions", () => {
    expect(CouncilRole.literals.filter(writesFiles)).toEqual(["delegate"])
    const skipping = [
      "--dangerously-skip-permissions",
      "--allow-dangerously-skip-permissions",
      "bypassPermissions",
      "dontAsk",
      "--dangerously-bypass-approvals-and-sandbox",
      "--yolo",
      "danger-full-access",
      "--full-auto",
      "--approve-for-me",
      "--ask-for-approval",
    ]
    for (const host of ["claude", "codex", "pi"] as const)
      for (const role of CouncilRole.literals) {
        const { args } = memberCommand(launch(host), role, "/work/x")
        for (const flag of skipping) expect(args).not.toContain(flag)
        // The task is never on the command line: it arrives on standard input.
        expect(args.every((word) => !word.includes("\n"))).toBe(true)
      }
  })

  test("a model, provider or effort that is not one plain word is refused, not passed on", () => {
    expect(launchProblem(launch("codex"))).toBeUndefined()
    for (const bad of ["--yolo", "two words", 'quo"te', "", "-m"])
      expect(launchProblem({ ...launch("codex"), model: bad })).toContain("model")
    expect(launchProblem({ ...launch("pi"), provider: "a b" })).toContain("provider")
    expect(launchProblem({ ...launch("claude"), effort: "high\nmax" })).toContain("effort")
  })
})

describe("a member's prompt", () => {
  const work = assignment({ objective: "Build the lexer", scope: ["its tests"] })

  test("a review carries the criteria, the range and the diff in a fence the diff cannot close", () => {
    const diff = "+ const a = 1\n```\n+ closing fence inside the diff\n"
    const prompt = reviewPrompt(work, [], { diff, range: "dev...HEAD" })
    expect(prompt).toContain("Objective: Build the lexer")
    expect(prompt).toContain("Acceptance criteria:")
    expect(prompt).toContain("The change under review (dev...HEAD):")
    expect(prompt).toContain("read-only")
    // The diff holds a run of three backticks, so the fence is longer.
    expect(prompt).toContain("````diff\n+ const a = 1")
    expect(prompt.trimEnd().endsWith("````")).toBe(true)
    expect(prompt).not.toContain("Ownership paths (write only here)")
  })

  test("a delegation is the Assignment's brief naming the member's own work tree, which is not a dispatch line", () => {
    const prompt = delegatePrompt(
      assignment({ ownershipPaths: ["src/lexer.ts"] }),
      [],
      "/tmp/holyagent-council-x",
    )
    expect(prompt).toContain("Work tree: /tmp/holyagent-council-x.")
    expect(prompt).toContain("/tmp/holyagent-council-x/src/lexer.ts")
    expect(prompt).toContain("evidence:")
    // A launch hook reads the first line of a dispatched specialist's prompt; this one is not it.
    expect(prompt.split("\n")[0]).not.toMatch(/^Role: /)
    expect(prompt).not.toMatch(/^Role: \S+ \(\S+\)\. Assignment: /m)
  })

  test("an opinion carries the Intent and the question", () => {
    const prompt = opinePrompt(
      intent({
        objective: "Ship the council",
        requirements: ["no repo control"],
        status: "Next: run",
      }),
      "Which member first?",
    )
    expect(prompt).toContain("Objective of the work: Ship the council")
    expect(prompt).toContain("- no repo control")
    expect(prompt).toContain("Status: Next: run")
    expect(prompt.trimEnd().endsWith("Question:\nWhich member first?")).toBe(true)
  })

  test("the diff limit is a number of characters the command refuses beyond", () => {
    expect(MAX_DIFF_CHARS).toBeGreaterThan(100_000)
  })
})
