import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { literalWorkflowName, workflowRefusal } from "../src/cli/workflow-check.ts"

const META = 'export const meta = { name: "w", description: "d" }'
const AGENT = "await agent('p', { agentType: 'holyagent:default-writer' })"

/** The refusal of a script made of the lines, with a vetted agent() call and the meta. */
const refusal = (...lines: ReadonlyArray<string>) =>
  Effect.runPromise(workflowRefusal([META, ...lines, AGENT].join("\n")))

/** The refusal of a script as it stands. */
const refusalOf = (script: string) => Effect.runPromise(workflowRefusal(script))

test("both Pi workflow instruction examples pass the literal specialist validator", async () => {
  for (const family of ["gpt-6", "gpt-6.2", "kimi-k3.1", "glm-5.4", "minimax-m4"]) {
    // The workflow example lives in the orchestration skill's workflow reference.
    const text = await Bun.file(
      `packages/runtime/src/instructions/${family}/skills/orchestration/references/workflow-scripts.md`,
    ).text()
    const script = /```js\n([\s\S]*?)\n```/.exec(text)?.[1]
    expect(script).toBeDefined()
    expect(
      await Effect.runPromise(
        workflowRefusal(script ?? "", new Set(["default-writer", "default-reader"]), "pi"),
      ),
    ).toBeUndefined()
  }
})

describe("the workflow check knows the Claude base agents and the old role names that alias them", () => {
  const named = (name: string) =>
    refusalOf(`${META}\nawait agent('p', { agentType: '${name}', effort: 'high' })`)

  test.each([
    "holyagent:light-reader",
    "holyagent:default-reader",
    "holyagent:heavy-reader",
    "holyagent:light-writer",
    "holyagent:default-writer",
    "holyagent:heavy-writer",
    "holyagent:default-visual",
    "holyagent:heavy-visual",
    "holyagent:default-inspector",
    "holyagent:heavy-inspector",
  ])("runs a script that names %s", async (name) => {
    expect(await named(name)).toBeUndefined()
  })

  test.each([
    "holyagent:light-visual",
    "holyagent:default-implementer",
    "holyagent:worker-implementation",
    "holyagent:reviewer-visual",
    "default-writer",
    "general-purpose",
  ])("refuses a script that names %s", async (name) => {
    expect(await named(name)).toContain("specialist")
  })
})

// One script for each way a workflow could hang or fill the memory of the host.
describe("the workflow check refuses scripts that could hang or exhaust memory", () => {
  const LOOP = "for (let i = 0; i < 40; i++)"

  test.each<readonly [string, string]>([
    ["a while loop", "let n = 0\nwhile (n < 3) { n += 1 }"],
    ["a do loop", "let n = 0\ndo { n += 1 } while (n < 3)"],
    ["a for loop with no bound", "for (let i = 0; ; i++) {}"],
    ["a for loop over a bound just above the limit", "for (let i = 0; i < 1001; i++) {}"],
    ["a for loop bounded by data", "for (let i = 0; i < args.n; i++) {}"],
    ["a for loop that counts away from its bound", "for (let i = 0; i < 10; i--) {}"],
    ["a for loop whose body resets the counter", "for (let i = 0; i < 10; i++) { i = 0 }"],
    [
      "loops nested past the total limit",
      "for (let i = 0; i < 1000; i++) { for (let j = 0; j < 1000; j++) {} }",
    ],
    [
      "a loop in a function called from a loop",
      "function inner() { for (let j = 0; j < 1000; j++) { log(j) } }\nfor (let i = 0; i < 1000; i++) { inner() }",
    ],
    [
      "too many nested passes over data",
      "const cs = args.entries\ncs.map((a) => { for (const b of cs) { cs.forEach((c) => log(c)) } })",
    ],
    ["a repeat with a huge count", "'x'.repeat(2 ** 30)"],
    ["a repeat with a count from data", "'x'.repeat(args.n)"],
    ["a repeat of a repeat", "log('x'.repeat(1000).repeat(500))"],
    ["padding to a width from data", "'x'.padStart(args.width)"],
    [
      "an async function that starts agents again",
      "async function f() { await agent('p', { agentType: 'holyagent:default-writer' }); return f() }\nawait f()",
    ],
    ["two functions that call each other", "function f() { g() }\nfunction g() { f() }\nf()"],
    ["an arrow function that calls itself", "const f = () => f()\nf()"],
    [
      "a function that runs the thunks it is given",
      "const t = (thunks) => parallel(thunks)\nconst make = () => [() => t(make())]\nawait t(make())",
    ],
    ["Array.from over an object with a length", "Array.from({ length: 1e9 }, () => 0)"],
    [
      "Array.from over parsed text",
      "log(Array.from(JSON.parse('{\"length\":100000000}'), (x, i) => i))",
    ],
    ["a write to a length", "const a = []\na.length = 4294967295\nfor (const x of a) {}"],
    ["a write far into an array", "const a = []\na[4294967294] = 1\nfor (const x of a) {}"],
    [
      "a for-of loop that grows what it walks",
      "const xs = [1]\nfor (const x of xs) { xs.push(x) }",
    ],
    [
      "a for-of loop that grows an alias of what it walks",
      "const a = [1]\nconst o = { b: a }\nfor (const x of a) { o.b.push(x) }",
    ],
    [
      "a for-of loop whose helper grows what it walks",
      "const a = [1]\nfunction grow(x) { a.push(x) }\nfor (const x of a) { grow(x) }",
    ],
    ["an array joined with itself in a loop", `let a = [1]\n${LOOP} { a = a.concat(a) }`],
    ["text joined with itself in a loop", `let s = 'x'\n${LOOP} { s = \`\${s}\${s}\` }`],
    [
      "a copy added back in a loop",
      `let a = [1]\n${LOOP} { const b = a.map((x) => x); a = [...a, ...b] }`,
    ],
    [
      "a doubling split over statements",
      `let a = [1]\n${LOOP} { const p = []\np.push(...a)\np.push(...a)\na = p.map((x) => x) }`,
    ],
    [
      "a doubling through a function",
      `const twice = (v) => [v, v]\nlet a = [1]\n${LOOP} { a = twice(a) }`,
    ],
    [
      "a chain of doublings",
      "const a = args.id\nconst b = a + a\nconst c = b + b\nconst d = c + c",
    ],
    ["a reduce that doubles", "log(args.items.reduce((acc) => acc.concat(acc), ['a']))"],
    ["a longer replacement in a loop", `let s = 'a'\n${LOOP} { s = s.replaceAll('a', 'aaaa') }`],
    [
      "a replacement that pastes the match twice",
      `let s = 'abcd'\n${LOOP} { s = s.replaceAll('abcd', '$&$&') }`,
    ],
    [
      "a split joined with a longer separator",
      `let s = 'abc'\n${LOOP} { s = s.split('').join('--') }`,
    ],
    ["a race that may be of nothing", "await Promise.race([])"],
  ])("refuses %s", async (_label, text) => {
    expect(await refusal(text)).toBeString()
  })

  // The shapes of the scripts the root writes, which a rule above must not catch.
  test.each<readonly [string, string]>([
    ["counted loops", "for (let i = 0; i < 1000; i++) { log(i) }\nfor (let i = 5; i > 0; i--) {}"],
    [
      "nested counted loops within the total limit",
      "for (let i = 0; i < 100; i++) { for (let j = 0; j < 100; j++) { log(i, j) } }",
    ],
    [
      "a for-of loop that fills another array",
      "const state = { seen: [] }\nfor (const e of args.entries) { state.seen.push(e.id)\nstate.seen.push(e.prompt) }",
    ],
    ["short repeats and padding", "log('=-'.repeat(500), '7'.padStart(2, '0'), 'a'.padEnd(10))"],
    [
      "a prompt builder that names its argument twice, for each id of a list",
      "const p = (id) => 'Assignment: ' + id + '. Read /briefs/' + id + '.md'\nconst done = []\nawait parallel(['a', 'b'].map((id) => () => agent(p(id), { agentType: 'holyagent:default-writer', label: id }).then(() => done.push(id))))",
    ],
    [
      "writers and their reviewers in a pipeline",
      "const r = await pipeline(args.entries, (e) => agent(`Do ${e.id}: ${e.prompt}`, { agentType: 'holyagent:default-writer', model: e.model, effort: e.effort, label: e.id }), (report, e) => agent('Review ' + e.id + ': ' + report, { agentType: 'holyagent:default-reader' }).then((review) => ({ id: e.id, report, review })))\nlog(r.filter((x) => x !== undefined).map((x) => x.id))",
    ],
    [
      "a helper called in sequence, and later stages over its results",
      "const start = (id, prompt) => agent(prompt, { agentType: 'holyagent:default-writer', label: id })\nconst results = []\nfor (const e of args.entries) { results.push(await start(e.id, e.prompt)) }\nconst [first, ...others] = results\nlog(first, Math.max(1, others.length))",
    ],
    [
      "an array copied from data and settled agents",
      "log(Array.from(args.items), Array.from(await Promise.all([Promise.resolve(1)])))\nawait Promise.allSettled([])",
    ],
    [
      "joins and replacements that do not feed themselves",
      "let out = ''\nfor (const x of args.items) { const lines = [out, x.name.replaceAll('a', 'bb')]; out = lines.join('\\n') }\nlog(args.items.map((x) => x.id).join(', '))",
    ],
    ["a reduce that appends", "log(args.items.reduce((acc, x) => acc.concat([x]), []))"],
    ["two nested passes over data", "const cs = args.entries\ncs.map((a) => cs.map((b) => b))"],
    ["comment marks of HTML in a string", "log(`a\n--> b`, 'a <!-- b')"],
  ])("allows %s", async (_label, text) => {
    expect(await refusal(text)).toBeUndefined()
  })
})

describe("the Pi mode checks the meta fragment and the program the package runs", () => {
  // The package evaluates a fragment cut from the source by pattern, on the host thread, where
  // `this.constructor.constructor` reaches `process`, and compiles the script as a classic script.
  const SPECIALISTS = new Set(["worker-implementation"])
  const PI_AGENT = "await agent('p', { agentType: 'worker-implementation' })"
  const PAYLOAD = '{ description: this.constructor.constructor("return process")() }'
  const OBJECT = '{ name: "a", description: "d" }'

  const piRefusal = (script: string) =>
    Effect.runPromise(workflowRefusal(script, SPECIALISTS, "pi"))
  /** The refusal of a script made of the lines under the Pi mode, with meta and a vetted agent(). */
  const piLines = (...lines: ReadonlyArray<string>) =>
    piRefusal([META, ...lines, PI_AGENT].join("\n"))

  test.each<readonly [string, string]>([
    ["a block comment", `export const meta = /* ${PAYLOAD} */ ${OBJECT}`],
    ["a line comment", `export const meta = // ${PAYLOAD}\n${OBJECT}`],
    ["a block comment with a nested brace", `export const meta = /* { { */ ${PAYLOAD}`],
  ])("refuses the meta fragment the package cuts from %s", async (_label, line) => {
    expect(await piRefusal(`${line}\n${PI_AGENT}`)).toContain("`meta`")
  })

  test.each<readonly [string, string]>([
    ["a call", '{ name: "a", description: String(1) }'],
    ["a getter", '{ name: "a", get description() { return "d" } }'],
    ["a computed key", '{ name: "a", ["description"]: "d" }'],
    ["a shorthand name", '{ name, description: "d" }'],
    ["a spread", '{ ...other, name: "a" }'],
    ["a template with an expression", "{ name: `a${1}`, description: 'd' }"],
    ["an identifier", '{ name: "a", description: Object }'],
    ["a regex", '{ name: "a", description: /x/ }'],
    ["an arrow function", '{ name: "a", description: () => 1 }'],
  ])("refuses a meta that holds %s", async (_label, object) => {
    expect(await piRefusal(`export const meta = ${object}\n${PI_AGENT}`)).toContain("`meta`")
  })

  test("refuses a script whose meta line is missing or repeated", async () => {
    expect(await piRefusal(PI_AGENT)).toContain("export const meta")
    expect(await piRefusal(`/*\n${META}\n*/\n${META}\n${PI_AGENT}`)).toContain("more than one")
  })

  test("allows a meta of literals, wherever the comments around it stand", async () => {
    expect(await piRefusal(`${META}\n${PI_AGENT}`)).toBeUndefined()
    expect(
      await piRefusal(
        `export const meta = /* the meta */ { name: "a", "description": 'd', n: 1, ok: true, none: null, phases: [{ title: "t", detail: "a}b" }] }\n${PI_AGENT}`,
      ),
    ).toBeUndefined()
    expect(
      await piRefusal(`export const meta = // the meta\n${OBJECT}\n${PI_AGENT}`),
    ).toBeUndefined()
    // The line is the package's meta wherever it stands; what it evaluates is the vetted literal.
    expect(await piRefusal(`const text = \`\n${META}\n\`\n${PI_AGENT}`)).toBeUndefined()
  })

  test("reads the script as a classic script, so an HTML-like comment hides what it hides", async () => {
    // In a classic script `<!--` and a line-leading `-->` start a comment; the function declared on
    // the commented line does not exist, so `workflow` is a global of the worker, not of the script.
    expect(
      await piLines(
        "let n = 0",
        "n <!--n; function workflow() { return 1 }",
        'await workflow({ scriptPath: "x.js" })',
      ),
    ).toContain("workflow")
    expect(
      await piLines(
        "--> function workflow() { return 1 }",
        'await workflow({ scriptPath: "x.js" })',
      ),
    ).toContain("workflow")
  })

  test.each<readonly [string, string]>([
    ["a block", "{ function f() { return 2 } }\nlog(f())"],
    ["an if", "const ok = true\nif (ok) { function g() { return 2 } }\nlog(1)"],
    ["a loop body", "for (let i = 0; i < 2; i++) { function h() { return i } }"],
    ["a case", "switch (1) { case 1: function k() { return 1 } }"],
    ["a try block", "try { function t() { return 1 } } catch (e) { log(e) }"],
  ])(
    "refuses a function declared in %s, which a classic script hoists out of it",
    async (_l, text) => {
      expect(await piLines(text)).toContain("declares a function inside a block")
    },
  )

  test("allows functions declared at the top of the script and of a function", async () => {
    expect(
      await piLines(
        "function one(n) { return n + 1 }",
        "function two(n) { function inner(m) { return one(m) }\nreturn inner(n) }",
        "log(two(1))",
      ),
    ).toBeUndefined()
  })

  test("refuses a script that closes the wrapper the package puts around it", async () => {
    expect(await piLines("})", "log(1)", ";(async () => {")).toContain("wrapper")
  })

  test("applies the rules of the Claude check to the program, with bare names", async () => {
    expect(
      await piRefusal(`${META}\nawait agent('p', { agentType: 'holyagent:default-writer' })`),
    ).toBeString()
    expect(await piRefusal(`${META}\nawait agent('p', { agentType: 'other' })`)).toBeString()
    expect(await piRefusal(`${META}\nlog(1)`)).toContain("starts no agent")
    expect(await piRefusal(`${META}\nawait Date.now()\n${PI_AGENT}`)).toBeString()
  })
})

describe("the literal workflow name", () => {
  test.each<readonly [string, string, string | undefined]>([
    ["a literal name", "export const meta = { name: 'w', description: 'd' }\nreturn 1", "w"],
    ["a quoted key", "export const meta = { 'name': \"q\" }", "q"],
    ["the last of two names", "export const meta = { name: 'a', name: 'b' }", "b"],
    ["a name that is no string", "export const meta = { name: 2 }", undefined],
    ["no name", "export const meta = { description: 'd' }", undefined],
    ["no meta", "return 1", undefined],
    [
      "two metas",
      "export const meta = { name: 'a' }\nexport const meta = { name: 'b' }",
      undefined,
    ],
    ["a call in the fragment", "export const meta = { name: String('a') }", undefined],
    ["a call elsewhere in the fragment", "export const meta = { name: 'a', x: f() }", undefined],
    ["a getter", "export const meta = { get name() { return 'a' } }", undefined],
    [
      "a constructor chain",
      'export const meta = { name: this.constructor.constructor("return 1")() }',
      undefined,
    ],
    ["an interpolated template", "export const meta = { name: `${x}` }", undefined],
    ["a syntax error", "export const meta = { name: ", undefined],
  ])("%s", (_label, script, expected) => {
    expect(Effect.runSync(literalWorkflowName(script))).toBe(expected)
  })
})
