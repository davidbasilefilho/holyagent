# Ahead-of-time builds

Every hook and command of the Claude Code plugin is a new Bun process, and most of its time went into reading JavaScript. Bun can compile that JavaScript to machine code beforehand ([Bun's documentation](https://bun.com/docs/compiler/aot)). The plugin starts from such a build when it has one that fits, and from its JavaScript otherwise, with the same output.

The median of 30 starts each, taken in turns with Bun 1.5.0 on a Linux machine with four cores that was also doing other work:

| Start                  | JavaScript | Build |
| ---------------------- | ---------- | ----- |
| `holyagent-cli help`   | 144 ms     | 33 ms |
| `hook stop-reminder`   | 168 ms     | 43 ms |
| `hook root-rules`      | 54 ms      | 28 ms |
| `holyagent state mode` | 447 ms     | 99 ms |

macOS and Windows are not measured yet.

## What happens at a start

`scripts/hook.js`, `root-rules.js`, `workflow-hook.js`, `holyagent.js` and `holyagent-cli.js` are the same small launcher, written from `packages/integrations/claude/src/launch.ts`. It looks for a build that is ready, and replaces itself with `bun --aot-program-file <build>`. If there is none, it loads `<name>.bundle.js` beside it.

The launcher runs in every process, so it only looks at file sizes and times. It never reads the build or waits for a download. Windows cannot replace a process, so there the build runs as a child.

The JavaScript runs when:

- your Bun is not the exact one that made the build, because Bun refuses a build of any other;
- there is no build for your system, or none was published for this version of the plugin;
- the build is not downloaded yet, or the download failed;
- the build was cut short or changed after it was checked;
- `HOLYAGENT_AOT=off` is set ([below](#turn-it-off));
- `BUN_OPTIONS` holds anything but `--smol`, because a build exits on some of Bun's flags, such as `--preload`;
- the command is `setup`, which loads its screen from disk, or `telemetry`, whose scheduled job runs only files whose owner it has checked;
- the plugin's data folder is unknown, as for a command run from a checkout.

Pi, Codex and the npm package always use their JavaScript, on Bun and on Node.

## Where a build is

| Step       | Where                                                                               | Why                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built      | `.github/workflows/aot.yml`, on Linux x64, macOS arm64 and Windows x64              | Bun compiles only for the system it runs on. These are the systems the other checks run on                                                                                    |
| Published  | The GitHub release `aot-<id>`, as `<system>.aot.gz` and `builds.json`               | About 10 MB for each system is too much for Git, the plugin or the npm package. A release of its own never changes a version's release                                        |
| Accepted   | `packages/integrations/claude/src/aot-builds.json`                                  | The checksums travel in the plugin's own commit, so a file of the release that is replaced after this is refused                                                              |
| Downloaded | By `scripts/aot-fetch.js`, which `session-start` starts                             | It is a process of its own that no hook waits for. It runs once for each session, and downloads only when the build on disk is missing or damaged                             |
| Stored     | `aot/` in the plugin's data folder, `~/.claude/plugins/data/<plugin>-<marketplace>` | An update replaces the plugin's folder but keeps this one                                                                                                                     |
| Removed    | By the next download, a week after it was stored                                    | A session that is still open may use the older one. Only files with the names of a build are removed. Claude Code removes the whole data folder when you uninstall the plugin |

The id is the version of Bun and a hash of the JavaScript that was compiled. One build holds every script, because they share most of their code.

**Checking a build.** The download unpacks the file, compares its size and SHA-256 with the ones in the plugin, and puts it in place in one step. Two sessions that start together each write a whole file. It then has the system write the file to the disk, and runs the build once, because a Bun for musl or for older processors has the same version and still cannot run it. Only then does it leave an empty `.ok` file. Its name holds the checksum and covers the size and time of the build and of Bun, and the launcher uses no build without it. An `aot/` folder that is a link is refused.

**Damage that keeps the size and the time** is not seen at a start, because reading the whole build each time would cost too much. Each `session-start` checks the content in the background instead. When it does not match, the `.ok` file goes first, so the plugin is back on JavaScript even without a network, and then the build is downloaded again. Until that check, hooks and commands can fail.

**When it does not work**, everything still runs as JavaScript. To see the reason, run the download by hand:

```sh
bun "<plugin>/scripts/aot-fetch.js" "<data folder>/aot"
```

## Turn it off

`HOLYAGENT_AOT=off` keeps every process that has it on JavaScript, and nothing is downloaded. Upper and lower case and spaces around it do not matter, and any other value leaves the builds on. To set it for every session, put it under `env` in Claude Code's `~/.claude/settings.json`. A build that is already there stays; delete the `aot/` folder to remove it.

## Publish a build

A push to `dev` that changes the scripts builds and publishes by itself. A push to `next` does the same only once `next` is protected, and until then its run is skipped. The plugin does not use the new build until its checksums are committed, and until then it runs as JavaScript:

1. Wait for the `Ahead-of-time build` run of the branch.
2. On a branch from it, run `bunx --no-install mise run aot:pin`. It fetches the checksums of the current scripts, makes the build of your own system again to compare it, and rebuilds the plugin. It fails when the build is not published or yours is different. Until this step, someone who can write to the repository's releases can replace the files and their checksums together, and the comparison covers only your own system.
3. Open a pull request with the result. Do this last before a release, because any later change to the scripts, a version bump included, makes the checksums old.

Old checksums do no harm: the build of the plugin leaves them out. Published releases stay, because an installed plugin may still download from them.

The same JavaScript gives the same bytes on the same system, so anyone can check a published build: `bun scripts/aot.ts source <folder>`, then `bun scripts/aot.ts compile <folder>`, and compare the checksum in `<system>.json`.
