import { expect, test } from "bun:test"

import { Glob } from "bun"

import {
  AGY_T3_WORDS,
  CLAUDE_T3_WORDS,
  CODEX_T3_WORDS,
  t3Rules,
} from "../src/instructions/t3-code.ts"

const INSTRUCTIONS = new URL("../src/instructions/", import.meta.url).pathname

/**
 * The tools of T3 Code v0.1.18-nightly.20261224.6733 that HolyAgent's text may name, from the
 * `Tool.make` calls of its MCP toolkits. When T3 Code renames one, correct the texts and this
 * list.
 */
const T3_TOOLS = new Set(
  `ci_logs ci_rerun delegate_task device_close device_list device_open device_screenshot
  html_preview html_render link_pull_request link_pull_requests preview_act preview_dialog
  preview_evaluate preview_navigate preview_open preview_recording_start preview_recording_stop
  preview_resize preview_set_appearance preview_snapshot preview_status preview_wait_for
  request_secret send_to_user t3_thread_send t3_worktree_handoff unwatch_pull_request
  watch_pull_request`.split(/\s+/),
)

const T3_NAME =
  /`(?:mcp__t3-code__)?((?:preview|device|html|ci|t3|link|unlink|watch|unwatch|pull_request|delegate|send_to)_[a-z_0-9]+|request_secret)`/g

/** The T3 Code tools a text names in code marks; a trailing `_*` names a group, not a tool. */
const named = (text: string) => [...text.matchAll(T3_NAME)].map(([, name]) => name!)

test("names only tools T3 Code has", async () => {
  const wrong: Array<string> = []
  for await (const path of new Glob("**/*.md").scan(INSTRUCTIONS))
    for (const name of named(await Bun.file(`${INSTRUCTIONS}${path}`).text()))
      if (!T3_TOOLS.has(name)) wrong.push(`${path}: ${name}`)
  expect(wrong).toEqual([])
})

test("gives every host the same rules apart from the words of its controls", () => {
  const texts = [CLAUDE_T3_WORDS, CODEX_T3_WORDS, AGY_T3_WORDS].map((words) => ({
    words,
    text: t3Rules(words),
  }))
  const shared = texts.map(({ words, text }) =>
    Object.values(words).reduce((rest, word) => {
      expect(rest.split(word)).toHaveLength(2)
      return rest.replace(word, "<host>")
    }, text),
  )
  expect(new Set(shared).size).toBe(1)
  expect(shared[0]).not.toMatch(
    /\{\{|AskUserQuestion|run_in_background|spawn_agent|invoke_subagent/,
  )
})
