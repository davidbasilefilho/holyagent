import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { OWNED_SKILLS, skillFiles } from "../../../runtime/src/instructions/skills.ts"
import { familySkills } from "../src/families.ts"
import { manifest } from "../src/generate.ts"

test("Pi SDK lists the user's skills and a family's package skills only when its folder is added", async () => {
  const home = await mkdtemp(join(tmpdir(), "holyagent-loader-"))
  try {
    const pkg = join(home, "package")
    const agent = join(home, ".pi", "agent")
    const user = join(agent, "skills", "unrelated", "SKILL.md")
    await mkdir(dirname(user), { recursive: true })
    await writeFile(
      user,
      "---\nname: unrelated\ndescription: unrelated user skill\n---\nuser body\n",
    )
    await mkdir(pkg, { recursive: true })
    await writeFile(join(pkg, "package.json"), manifest().content)
    await mkdir(join(pkg, "prompts"), { recursive: true })
    await writeFile(
      join(pkg, "prompts", "package-proof.md"),
      "---\ndescription: package fixture\n---\npackage prompt\n",
    )
    for (const file of await Effect.runPromise(skillFiles("kimi-k3.1", (source) => source))) {
      const dest = join(pkg, familySkills("kimi-k3.1"), file.path)
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, file.content)
    }
    await writeFile(join(agent, "settings.json"), JSON.stringify({ packages: [pkg] }))
    const sdk = Bun.resolveSync("@earendil-works/pi-coding-agent", import.meta.dir)
    // The extension adds the family folder when Pi discovers resources; the loader's additional skill
    // path stands in for it, since the extension is not loaded here.
    const family = join(pkg, familySkills("kimi-k3.1"))
    const script = `import { DefaultResourceLoader } from ${JSON.stringify(sdk)};
const load = async (additionalSkillPaths) => {
  const loader = new DefaultResourceLoader({ cwd: ${JSON.stringify(home)}, agentDir: ${JSON.stringify(agent)}, noExtensions: true, noThemes: true, noContextFiles: true, additionalSkillPaths });
  await loader.reload();
  return { skills: loader.getSkills().skills.map(s => s.name).sort(), prompts: loader.getPrompts().prompts.map(p => p.name) };
};
console.log(JSON.stringify({ bare: await load([]), selected: await load([${JSON.stringify(family)}]) }));`
    const child = Bun.spawn([process.execPath, "-e", script], {
      env: { ...process.env, HOME: home, PI_OFFLINE: "1" },
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    expect({ code, stderr }).toEqual({ code: 0, stderr: "" })
    const prompts = ["package-proof"]
    expect(JSON.parse(stdout.trim())).toEqual({
      bare: { skills: ["unrelated"], prompts },
      selected: {
        skills: ["unrelated", ...OWNED_SKILLS.map(({ name }) => name)].toSorted(),
        prompts,
      },
    })
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("npm's package whitelist ships every family's skills and the manifest leaves the choice to the extension", async () => {
  const { build } = await import("../build.ts")
  const { DIST_DIRECTORY } = await import("../src/files.ts")
  const root = await mkdtemp(join(tmpdir(), "holyagent-npm-pack-"))
  try {
    const files = await build(root)
    const pkg = join(root, DIST_DIRECTORY)
    const manifest = JSON.parse(await Bun.file(join(pkg, "package.json")).text()) as {
      pi: Record<string, unknown>
    }
    expect(manifest.pi).not.toHaveProperty("skills")
    const child = Bun.spawn(
      [
        "npm",
        "pack",
        "--dry-run",
        "--json",
        "--ignore-scripts",
        "--offline",
        "--cache",
        join(root, "cache"),
      ],
      {
        cwd: pkg,
        env: { PATH: process.env.PATH, HOME: root },
        stdout: "pipe",
        stderr: "pipe",
      },
    )
    const [out, err, exit] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    expect(exit, err).toBe(0)
    // npm 12.2 answers with an object by package name, and earlier ones with a list.
    const packed = JSON.parse(out) as Record<string, { files: Array<{ path: string }> }>
    const paths =
      Object.values(packed)[0]
        ?.files.map(({ path }) => path)
        .toSorted() ?? []
    const expected = files
      .filter((file) => file.startsWith(`${DIST_DIRECTORY}/skills/`))
      .map((file) => file.slice(`${DIST_DIRECTORY}/`.length))
      .toSorted()
    expect(expected.length).toBeGreaterThan(0)
    expect(paths.filter((path) => path.startsWith("skills/"))).toEqual(expected)
    expect(paths.some((path) => path.startsWith("guidance/"))).toBe(false)
    for (const family of ["gpt-6", "gpt-6.3", "kimi-k3.1"]) {
      expect(paths).toContain(`skills/${family}/hillclimb/SKILL.md`)
      for (const removed of [
        "evidence-judging",
        "holyagent-workflow",
        "performance-iteration",
        "visual-judging",
      ])
        expect(paths).not.toContain(`skills/${family}/${removed}/SKILL.md`)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 30000)
