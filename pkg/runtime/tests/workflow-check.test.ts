import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { literalWorkflowName, workflowRefusal } from "../src/cli/workflow-check.ts"

const META = 'export const meta = { name: "w", description: "d" }'
const AGENT = "await agent('p', { agentType: 'default-writer' })"
const SPECIALISTS = new Set(["default-writer", "default-reader"])

/** The refusal of a script made of the lines, with a vetted agent() call and the meta. */
const refusal = (...lines: ReadonlyArray<string>) =>
  Effect.runPromise(workflowRefusal([META, ...lines, AGENT].join("\n"), SPECIALISTS))

/** The refusal of a script as it stands. */
const refusalOf = (script: string) => Effect.runPromise(workflowRefusal(script, SPECIALISTS))

/** A workflow script of these lines. */
const script = (...lines: ReadonlyArray<string>) => [META, ...lines].join("\n")
/** An `agent()` call whose options carry the given agentType source text. */
const start = (agentType: string) =>
  `await agent("p", { agentType: ${agentType}, model: "sonnet", effort: "high" })`
/** An `agent()` call that names a specialist of the plugin. */
const GOOD = start('"default-writer"')
/** A writer stage and a review stage over the entries, as the root writes them. */
const ALLOWED_SCRIPT = script(
  "const results = await pipeline(",
  "  args.entries,",
  '  (entry) => agent(`Do ${entry.id}: ${entry.prompt}`, { agentType: "default-writer", model: entry.model, effort: entry.effort, label: entry.id }),',
  "  (report, entry) => agent('Review ' + entry.id + ': ' + report, { label: entry.agent, agentType: 'default-reader', }).then((review) => ({ id: entry.id, report, review })),",
  ")",
  "return Object.fromEntries(results.map((result) => [result.id, result]))",
)

/** Characters that JavaScript reads as whitespace or a line end, and that are not ASCII. */
const LOOKALIKES = [0x00a0, 0x1680, 0x2003, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]

describe("the workflow check asks for a plain script that starts specialists", () => {
  /** Fails with the scripts of the list the check allows; it must refuse each. */
  const expectRefused = async (scripts: ReadonlyArray<string>) => {
    const allowed: Array<string> = []
    for (const text of scripts) {
      if ((await refusalOf(text)) === undefined) allowed.push(text)
    }
    expect(allowed).toEqual([])
  }
  /** The same for lines that stand beside a call the check would allow. */
  const expectRefusedBeside = (lines: ReadonlyArray<string>) =>
    expectRefused(lines.map((line) => script(GOOD, line)))

  // Each is ordinary script a workflow is written with, so a refusal stops the work.
  test("allows the scripts a workflow needs when every agent is a specialist", async () => {
    const scripts = [
      ALLOWED_SCRIPT,
      script(
        "phase('Write')",
        "const [first, ...others] = args.entries",
        "const { id: firstId, prompt = 'p', ...rest } = first",
        "log(`writing ${firstId} of ${args.entries.length}, budget ${budget.remaining()} of ${budget.total}`, rest)",
        "const written = await parallel(others.map((entry) => () => agent(entry.prompt, { agentType: 'default-writer', label: entry.id, phase: 'Write' })))",
        "const checked = await pipeline(written, async (report, at) => {",
        "  const text = String(report ?? '').trim()",
        "  if (text === '') return null",
        "  return await agent(text, { \"agentType\": 'default-reader', model: 'sonnet', effort: 'high', })",
        "})",
        "return { checked, n: Math.max(1, Number(1.5e3) + parseInt('2', 10)), json: JSON.stringify(others) }",
      ),
      script(
        "// agent('p', { agentType: 'other' }) and eval(this)",
        "const note = \"agent('p'); workflow('x'); eval café\"",
        "const fetchCount = 4 / 2 + 0x1f + 1_000",
        "const entry = { id: 1, agent: 'x' }",
        GOOD,
      ),
      script(
        "const total = size(args)",
        "function size(value) { const total = JSON.stringify(value).length; return total }",
        "try { log(size(1)) } catch (error) { log(error.message) } finally { log('done') }",
        "for (let k = 0; k < 3; k++) { if (k === 2) continue; if (k > 5) break }",
        "switch (total) { case 1: log('one'); break; default: log(total > 1 ? 'many' : 'none') }",
        "log(args?.entries, args.entries[0], [3, 1].sort((a, b) => a - b).reduce((sum, x) => sum + x, 0))",
        GOOD,
      ),
      script(
        "const state = { count: 0, seen: [] }",
        "const result = await agent('p', { agentType: 'default-reader' })",
        "state.count += 1",
        "state.seen.push(args.entries[0])",
        "result.note = 'x'",
        "function bump() { state.count = state.count + 1 }",
        "bump()",
      ),
      `export const meta = { name: "w", description: "d", phases: [{ title: "Write", model: "sonnet" }], whenToUse: "x" }\n${GOOD}`,
    ]
    for (const text of scripts) expect(await refusalOf(text)).toBeUndefined()
  })

  test("refuses an agent that is not a specialist of the plugin", async () => {
    const names = [
      '"other:worker-implementation"',
      '"general-purpose"',
      '"nobody"',
      '"worker-implementation"',
      '"holyagent:default-writer"',
      '"default-writer "',
    ]
    await expectRefused(names.map((name) => script(start(name))))
    await expectRefusedBeside(names.map(start))
  })

  test("refuses an agent() call whose agent or options it cannot read", async () => {
    await expectRefusedBeside([
      'await agent("p")',
      'await agent("p", { model: "sonnet" })',
      'await agent("p", options)',
      'await agent("p", { agentType: "default-reader", ...args })',
      'await agent("p", { ...args, agentType: "default-reader" })',
      "await agent(...args.entries)",
      'await agent("p", { agentType: "default-reader" }, args)',
      start("args.kind"),
      start('"holyagent:" + args.name'),
      start("`default-reader`"),
      start('args.flag ? "default-reader" : "other"'),
      'await agent("p", { ["agent" + "Type"]: "other", agentType: "default-reader" })',
      'await agent("p", { agentType: "default-reader", agentType: "other" })',
      'await agent("p", { agentType: "default-reader", "agent\\u0054ype": "other" })',
      'await agent("p", { agentType: "default-reader", get model() { return 1 } })',
      'await agent("p", { agentType: "default-reader", permissionMode: "bypassPermissions" })',
      'await agent("p", { agentType: "default-reader", isolation: "worktree" })',
      'await agent("p", { agentType: "default-reader", "__proto__": { agentType: "general-purpose" } })',
      'await agent("p", { agentType: "default-reader", __proto__: { agentType: "general-purpose" } })',
    ])
  })

  test("refuses a script that reaches agent() by another way", async () => {
    await expectRefusedBeside([
      'const run = agent\nawait run("p", { agentType: "other" })',
      'await agent.call(null, "p", { agentType: "other" })',
      'await agent?.("p", { agentType: "other" })',
      "await pipeline(args.entries, agent)",
      '((agent) => agent("p", { agentType: "default-reader" }))(log)',
      '(0, agent)("p", { agentType: "general-purpose" })',
      "agent = (prompt, options) => 1",
      "function agent() { return 1 }",
      'await globalThis.agent("p", { agentType: "other" })',
      'arguments[0]("p", { agentType: "other" })',
      'await workflow("holyagent:x", {})',
      'ag\\u0065nt("p", { agentType: "other" })',
    ])
  })

  // Each reaches the Function constructor, a host global or another scope, so it runs any code.
  test("refuses a script that can run other code or reach the host", async () => {
    await expectRefusedBeside([
      "eval(\"agent('p', { agentType: 'other' })\")",
      'new Function("return 1")()',
      `[].at['constructor']('return agent("p",{agentType:"general-purpose"})')()`,
      "[].at[`constructor`]('return 1')()",
      '({})["const" + "ructor"]["const" + "ructor"]("return agent")()',
      '({})["\\x63onstructor"]("return 1")()',
      '(() => 1).constructor("return 1")()',
      '5..constructor.constructor("return agent")()',
      'const { "constructor": F } = Array\nF("return agent")()',
      'const { ["con" + "structor"]: F } = Math.max\nF("return 1")()',
      "const { constructor } = Array\nconstructor('return 1')()",
      'const of = Array\nconst F = of["constructor"]\nF("return 1")()',
      "const i = 'constructor'\nlog(args[i])",
      "log(args?.['entries'])",
      "log(args.__proto__)",
      "log(args.__lookupGetter__)",
      "log(Array.prototype)",
      "Object.getPrototypeOf(async () => 1)",
      "Reflect.ownKeys(args)",
      "await Bun.$`echo hi`",
      "await fetch('http://x')",
      "setTimeout(() => 1, 1)",
      "log(Date.now())",
      "log(process.env)",
      "const f = (a = fetch) => a\nf()",
      "const m = await import('x')",
      "import fs from 'fs'",
      "log(import.meta)",
    ])
  })

  // A name is allowed only when an enclosing scope declares it or it is one of the few free globals.
  test("refuses a name the script did not declare where it uses it", async () => {
    await expectRefusedBeside([
      "log(undeclaredName)",
      "const f = (fetch) => 1\nawait fetch('http://x')",
      "{ const fetch = 1 }\nawait fetch('http://x')",
      "try { log(1) } catch (Bun) { log(Bun) }\nBun.spawn(['ls'])",
      "function f() { const inner = 1 }\nlog(inner)",
      "for (const item of args.entries) { log(item) }\nlog(item)",
      "const Math = { max: () => 1 }",
      "const f = (JSON) => JSON",
      "const { fetch } = args",
      "total = 1",
    ])
  })

  // The runtime may call a built-in later with options of its own, so none may be changed or aliased.
  test("refuses a script that changes, aliases or hands on a built-in or its input", async () => {
    await expectRefusedBeside([
      "Math.max = () => 1",
      "budget.total = 0",
      "budget.raise(10)",
      "const b = budget\nlog(b.total)",
      "Object.assign(Math, { max: (a) => a })",
      "Object.defineProperty(Math, 'max', { value: 1 })",
      "Object.freeze(JSON)",
      "const o = Math\no.max = () => 1",
      "const { assign } = Object\nassign(Math, {})",
      "log([Math])",
      "const f = () => Math\nf()",
      "const stringify = JSON.stringify\nlog(stringify(1))",
      "log(['1'].map(JSON.parse))",
      "Promise.resolve(1).then(log)",
      "const m = args.entries.map\nlog(m)",
      "const xs = [1]\nlog([2].map((x) => x, xs))",
      "log(Array.from([1], (x) => x, args))",
      "args.entries = []",
      "const f = (row) => { row.done = true }\nf(args)",
      "let o = {}\no = Math\no.max = 1",
      "try { log(1) } catch (e) { e.stack = 'x' }",
      "log.call(null, 1)",
      "args.entries.run()",
    ])
  })

  // Only a closed set of syntax is read, so one construct of each kind shows the rest is refused.
  test("refuses syntax it does not read and for code it cannot parse", async () => {
    await expectRefusedBeside([
      "const r = /a+/g\nlog(r)",
      `const r = /"/\n${start('"other:x"')}\n// "`,
      "log`x`",
      "const m = new Map()",
      "log(this)",
      "class A {}",
      "const o = { a() { return 1 } }",
      "function* g() { yield 1 }",
      "outer: for (const x of args.entries) { break outer }",
      "delete args.entries",
      'const o = { ["a"]: 1 }',
      "with (args) { log(entries) }",
      "export const other = 1",
      'const x = "abc',
      "/* abc",
      "}",
      "foo(",
      `// note${String.fromCharCode(0x2028)}${start('"other:x"')}`,
    ])
    await expectRefused(
      LOOKALIKES.map((code) =>
        script(
          GOOD,
          `await${String.fromCharCode(code)}agent("p", { agentType: "general-purpose" })`,
        ),
      ),
    )
  })

  test("refuses a meta that is not a literal, and for a script that starts no agent", async () => {
    await expectRefused([
      `export const meta = { name: String(1), description: 'd' }\n${GOOD}`,
      `export const meta = { ...args }\n${GOOD}`,
      `export let meta = {}\n${GOOD}`,
      `export const other = {}\n${GOOD}`,
      "",
      script("return 1"),
      script(`// ${GOOD}`),
    ])
  })

  test("refuses, and does not fail, for scripts that nest too deep", async () => {
    const open = "`$" + "{"
    const close = "}`"
    for (const nested of [
      `${open.repeat(20000)}x${close.repeat(20000)}`,
      `${"(".repeat(20000)}x${")=>".repeat(20000)}`,
      `${"(".repeat(100000)}${")".repeat(100000)}`,
    ])
      expect(await refusalOf(script(GOOD, nested))).toBeString()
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
      "async function f() { await agent('p', { agentType: 'default-writer' }); return f() }\nawait f()",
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
      "const p = (id) => 'Assignment: ' + id + '. Read /briefs/' + id + '.md'\nconst done = []\nawait parallel(['a', 'b'].map((id) => () => agent(p(id), { agentType: 'default-writer', label: id }).then(() => done.push(id))))",
    ],
    [
      "writers and their reviewers in a pipeline",
      "const r = await pipeline(args.entries, (e) => agent(`Do ${e.id}: ${e.prompt}`, { agentType: 'default-writer', model: e.model, effort: e.effort, label: e.id }), (report, e) => agent('Review ' + e.id + ': ' + report, { agentType: 'default-reader' }).then((review) => ({ id: e.id, report, review })))\nlog(r.filter((x) => x !== undefined).map((x) => x.id))",
    ],
    [
      "a helper called in sequence, and later stages over its results",
      "const start = (id, prompt) => agent(prompt, { agentType: 'default-writer', label: id })\nconst results = []\nfor (const e of args.entries) { results.push(await start(e.id, e.prompt)) }\nconst [first, ...others] = results\nlog(first, Math.max(1, others.length))",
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

describe("the workflow check reads the meta fragment and the program the package runs", () => {
  // The package evaluates a fragment cut from the source by pattern, on the host thread, where
  // `this.constructor.constructor` reaches `process`, and compiles the script as a classic script.
  const PAYLOAD = '{ description: this.constructor.constructor("return process")() }'
  const OBJECT = '{ name: "a", description: "d" }'

  test.each<readonly [string, string]>([
    ["a block comment", `export const meta = /* ${PAYLOAD} */ ${OBJECT}`],
    ["a line comment", `export const meta = // ${PAYLOAD}\n${OBJECT}`],
    ["a block comment with a nested brace", `export const meta = /* { { */ ${PAYLOAD}`],
  ])("refuses the meta fragment the package cuts from %s", async (_label, line) => {
    expect(await refusalOf(`${line}\n${AGENT}`)).toContain("`meta`")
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
    expect(await refusalOf(`export const meta = ${object}\n${AGENT}`)).toContain("`meta`")
  })

  test("refuses a script whose meta line is missing or repeated", async () => {
    expect(await refusalOf(AGENT)).toContain("export const meta")
    expect(await refusalOf(`/*\n${META}\n*/\n${META}\n${AGENT}`)).toContain("more than one")
  })

  test("allows a meta of literals, wherever the comments around it stand", async () => {
    expect(await refusalOf(`${META}\n${AGENT}`)).toBeUndefined()
    expect(
      await refusalOf(
        `export const meta = /* the meta */ { name: "a", "description": 'd', n: 1, ok: true, none: null, phases: [{ title: "t", detail: "a}b" }] }\n${AGENT}`,
      ),
    ).toBeUndefined()
    expect(await refusalOf(`export const meta = // the meta\n${OBJECT}\n${AGENT}`)).toBeUndefined()
    // The line is the package's meta wherever it stands; what it evaluates is the vetted literal.
    expect(await refusalOf(`const text = \`\n${META}\n\`\n${AGENT}`)).toBeUndefined()
  })

  test("reads the script as a classic script, so an HTML-like comment hides what it hides", async () => {
    // In a classic script `<!--` and a line-leading `-->` start a comment; the function declared on
    // the commented line does not exist, so `workflow` is a global of the worker, not of the script.
    expect(
      await refusal(
        "let n = 0",
        "n <!--n; function workflow() { return 1 }",
        'await workflow({ scriptPath: "x.js" })',
      ),
    ).toContain("workflow")
    expect(
      await refusal(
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
      expect(await refusal(text)).toContain("declares a function inside a block")
    },
  )

  test("allows functions declared at the top of the script and of a function", async () => {
    expect(
      await refusal(
        "function one(n) { return n + 1 }",
        "function two(n) { function inner(m) { return one(m) }\nreturn inner(n) }",
        "log(two(1))",
      ),
    ).toBeUndefined()
  })

  test("refuses a script that closes the wrapper the package puts around it", async () => {
    expect(await refusal("})", "log(1)", ";(async () => {")).toContain("wrapper")
  })

  test("takes only the names of the specialists, and wants one", async () => {
    expect(
      await refusalOf(`${META}\nawait agent('p', { agentType: 'holyagent:default-writer' })`),
    ).toBeString()
    expect(await refusalOf(`${META}\nawait agent('p', { agentType: 'other' })`)).toBeString()
    expect(await refusalOf(`${META}\nlog(1)`)).toContain("starts no agent")
    expect(await refusalOf(`${META}\nawait Date.now()\n${AGENT}`)).toBeString()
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
