import { cp, mkdtemp, realpath, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { basename, join } from "node:path"

import { $ } from "bun"

const root = join(import.meta.dir, "..")

/** Builds `trial`, the program that changes records with this package, and gives how to remove it. */
export const buildTrial = async () => {
  // What the compiler keeps is large, so every run uses the same folder for it.
  const cache = process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache")
  const store = join(cache, "holyagent-blood", `${basename(join(root, "../.."))}-state-trial`)
  const built = await realpath(await mkdtemp(join(tmpdir(), "holyagent-state-trial-")))
  // A workspace of its own, as a library with a program would need the rights of the program.
  const sources = [...new Bun.Glob("*.blood").scanSync(root)]
  for (const name of sources.filter((name) => !name.endsWith("_tests.blood")))
    await cp(join(root, name), join(built, "work/state", name))
  await cp(join(root, "tests/trial"), join(built, "work/trial"), { recursive: true })
  await Bun.write(
    join(built, "work/workspace.blood"),
    'Workspace { members: ["state", "trial"] }\n',
  )
  const blood = (await $`bunx --no-install mise which blood`.cwd(root).text()).trim()
  const trial = join(built, "trial")
  await $`${blood} build state_trial.main -o ${trial}`
    .cwd(join(built, "work"))
    .env({ ...process.env, BLOOD_CPU: "generic", BLOOD_DB: store })
    .quiet()
  return { trial, remove: () => rm(built, { recursive: true, force: true }) }
}
