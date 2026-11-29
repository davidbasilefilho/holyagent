import { join } from "node:path"

import { codexSkillFiles } from "../src/setup/codex/assets.ts"

for (const { path, content } of codexSkillFiles) {
  await Bun.write(join(import.meta.dir, "../../..", ".agents", path), content, { createPath: true })
}
