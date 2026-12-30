import { cp, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

const packages = join(import.meta.dir, "../..")

/**
 * Builds the program in `tests/trial` of the package `name`, which lets a test call the package,
 * and gives how to remove it. `needs` names the packages it depends on.
 */
export const buildTrial = async (name = "state", needs: ReadonlyArray<string> = []) => {
  const root = join(packages, name)
  const built = await realpath(await mkdtemp(join(tmpdir(), `holyagent-${name}-trial-`)))
  // A workspace of its own, as a library with a program would need the rights of the program.
  for (const each of [name, ...needs])
    for (const file of new Bun.Glob("*.blood").scanSync(join(packages, each)))
      if (!file.endsWith("_tests.blood"))
        await cp(join(packages, each, file), join(built, "work", each, file))
  await cp(join(root, "tests/trial"), join(built, "work/trial"), { recursive: true })
  await Bun.write(
    join(built, "work/workspace.blood"),
    `Workspace { members: ${JSON.stringify([name, ...needs, "trial"])} }\n`,
  )
  await cp(join(packages, "../package.lock"), join(built, "work/package.lock"))
  const blood = (await $`bunx --no-install mise which blood`.cwd(root).text()).trim()
  const trial = join(built, "trial")
  // The compiler refuses a store that another workspace uses, and test files build at the same time.
  await $`${blood} build ${name}_trial.main -o ${trial}`
    .cwd(join(built, "work"))
    .env({ ...process.env, BLOOD_CPU: "generic", BLOOD_DB: join(built, "store") })
    .quiet()
  return { trial, remove: () => rm(built, { recursive: true, force: true }) }
}
