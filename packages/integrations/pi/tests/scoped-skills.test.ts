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
      env: { ...process.env, HOME: home, USERPROFILE: home, PI_OFFLINE: "1" },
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

test("Pi role prompts route only mapped family skills and keep bodies out", async () => {
  const { ROUTES } = await import("../../../runtime/src/domain/route.ts")
  const { piSkillAccess } = await import("../../../runtime/src/pi/skills.ts")
  const { PI_ROOT_PROMPTS } = await import("../../../runtime/src/pi/root-prompt.ts")
  const { agentFiles } = await import("../src/agents.ts")
  for (const family of ["kimi-k3.1", "gpt-6", "gpt-6.2"] as const) {
    const agents = await agentFiles(family)
    const access = piSkillAccess(family, "${HOLYAGENT_PI_ROOT}")
    for (const route of ROUTES) {
      const prompt = agents.find((file) => file.path.endsWith(`/${route.agent}.md`))?.content ?? ""
      if (OWNED_SKILLS.some((entry) => entry.roles.includes(route.roleTask)))
        expect(prompt).toContain(access.load)
      for (const entry of OWNED_SKILLS)
        expect(prompt.includes(`/skills/${family}/${entry.name}/SKILL.md`)).toBe(
          entry.roles.includes(route.roleTask),
        )
      const needsDocumentation = [
        "Librarian.lookup",
        "Librarian.research",
        "Worker.implementation",
        "Worker.integration",
        "Worker.debugging",
      ].some((role) => role === route.roleTask)
      expect(prompt.includes("Context7 CLI is a required standard dependency")).toBe(
        needsDocumentation,
      )
      expect(prompt).not.toContain("# HolyAgent workflow")
      expect(prompt).not.toContain("## Evidence arbitration")
    }
    const root = PI_ROOT_PROMPTS[family]
    expect(root).toContain(`/skills/${family}/holyagent-workflow/SKILL.md`)
    expect(root).toContain(`/skills/${family}/hillclimb/SKILL.md`)
    expect(root).toContain("Your final pass decides visual acceptance")
    expect(root).toContain("## Evidence arbitration")
    expect(root).not.toContain("# Hillclimb iteration")
    expect(root).not.toContain("# HolyAgent workflow")
    expect(root).not.toContain("Context7 CLI is a required standard dependency")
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
        env: { PATH: process.env.PATH, HOME: root, USERPROFILE: root },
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
    const packed = JSON.parse(out) as Array<{ files: Array<{ path: string }> }>
    const paths = packed[0]?.files.map(({ path }) => path).toSorted() ?? []
    const expected = files
      .filter((file) => file.startsWith(`${DIST_DIRECTORY}/skills/`))
      .map((file) => file.slice(`${DIST_DIRECTORY}/`.length))
      .toSorted()
    expect(expected.length).toBeGreaterThan(0)
    expect(paths.filter((path) => path.startsWith("skills/"))).toEqual(expected)
    expect(paths.some((path) => path.startsWith("guidance/"))).toBe(false)
    for (const family of ["gpt-6", "gpt-6.2", "kimi-k3.1"]) {
      expect(paths).toContain(`skills/${family}/holyagent-workflow/SKILL.md`)
      expect(paths).toContain(`skills/${family}/hillclimb/SKILL.md`)
      for (const removed of [
        "documentation-lookup",
        "evidence-judging",
        "performance-iteration",
        "visual-judging",
      ])
        expect(paths).not.toContain(`skills/${family}/${removed}/SKILL.md`)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 30000)
