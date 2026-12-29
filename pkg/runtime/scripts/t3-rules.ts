import { join } from "node:path"

import { T3_RULES } from "../src/instructions/t3-code.ts"

// Blood cannot read a file into a program while it builds, so its copy of the text is written here.
if (T3_RULES.includes('"#')) throw new Error('t3-code.md: `"#` ends a raw string of Blood')
await Bun.write(
  join(import.meta.dir, "../../../apps/holyagent/t3_rules.blood"),
  `namespace holyagent

/// How to work in a thread of T3 Code. \`mise run build\` writes this file from
/// pkg/runtime/src/instructions/t3-code.md.
priv const T3_RULES: str = r#"${T3_RULES}"#
`,
)
