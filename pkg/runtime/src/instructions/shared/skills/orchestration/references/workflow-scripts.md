# Workflow scripts

Inline workflow scripts auto-run without interrupting the person with a permission prompt only when the static PreToolUse check can prove they stay bounded and side-effect free.

## Avoiding unnecessary permission prompts

- Pass only `script` and `args` to the `Workflow` tool—passing `scriptPath`, `name`, or resume falls back to a manual prompt.
- Include exactly one `export const meta = { ... }` made of literals only.
- In every `agent(prompt, { ... })` call, pass a string-literal `agentType` from the ten `holyagent:<tier>-<kind>` specialists and stick to `agentType`, `model`, `effort`, `label`, and `phase`.
- Keep iteration statically provable and small: simple counted `for` loops up to 1,000 iterations (nested up to 10,000), at most two nested data-iteration constructs (`for...of`, `for...in`, array callbacks, pipeline stages), and bounded repeats or array indices (up to 1,000).
- Skip constructs the checker rejects: `Promise.race`, `workflow()`, host globals and runtime APIs, reflection or prototype properties, regexes, classes, `new`, `this`, `while`/`do`, recursion, shadowing declarations, computed member access beyond simple literals such as `x[0]`, self-doubling arrays, or mutating an array while iterating it.

## Structure

Use `pipeline()` for each writer-plus-review pair and `parallel()` for a shared review stage, returning `{ done: [ids] }`. Keep repair rounds outside the workflow script—retrying inside a script hides failures and burns loops—and record workflow launches as `--agent workflow:<run-id>/<id>`.
