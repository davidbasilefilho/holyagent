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

The launcher runs in every process, so it only looks at file sizes and times. It never reads the build, uses the network or waits for a download. Windows cannot replace a process, so there the build runs as a child.

The JavaScript runs when:

- your Bun is not the exact one that made the build, because Bun refuses a build of any other;
- there is no build for your system, or none is published for these scripts yet;
- the build is not downloaded yet, or the download failed or was refused;
- the build was cut short or changed after it was checked;
- `HOLYAGENT_AOT=off` is set ([below](#turn-it-off));
- `BUN_OPTIONS` holds anything but `--smol`, because a build exits on some of Bun's flags, such as `--preload`;
- the command is `setup`, which loads its screen from disk, or `telemetry`, whose scheduled job runs only files whose owner it has checked;
- the plugin's data folder is unknown, as for a command run from a checkout.

Pi, Codex and the npm package always use their JavaScript, on Bun and on Node.

## Where a build is

The scripts carry only the id of their build: the version of Bun and a hash of the JavaScript and the options it is compiled with. `mise run build` works it out each time, so it always fits the scripts and nobody has to update it. One build holds every script, because they share most of their code.

| Step       | Where                                                                               | Why                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built      | `.github/workflows/aot.yml`, on Linux x64, macOS arm64 and Windows x64              | Bun compiles only for the system it runs on. These are the systems the other checks run on                                                                                    |
| Recorded   | `builds.json` in the tag `holyagent-aot-<id>`                                       | It holds the checksums. Only the reconcile App can create a tag named `holyagent-aot-*`, and nobody can change or delete one, so the first record of an id is the only one    |
| Published  | The GitHub release of the same tag, as `<system>.aot.gz`                            | About 10 MB for each system is too much for Git, the plugin or the npm package. A file that is replaced later no longer matches the record, and is refused                    |
| Downloaded | By `scripts/aot-fetch.js`, which `session-start` starts                             | It is a process of its own that no hook waits for. It runs once for each session, and downloads only when the build or its record on disk is missing or damaged               |
| Stored     | `aot/` in the plugin's data folder, `~/.claude/plugins/data/<plugin>-<marketplace>` | An update replaces the plugin's folder but keeps this one                                                                                                                     |
| Removed    | By the next download, a week after it was stored                                    | A session that is still open may use the older one. Only files with the names of a build are removed. Claude Code removes the whole data folder when you uninstall the plugin |

The tag points at a commit of its own, which has no parent and holds only `builds.json`.

**Checking a build.** The download always checks the certificate of the server, even where `NODE_TLS_REJECT_UNAUTHORIZED=0` turns that off for other programs, because the connection is what vouches for the record. It reads the record and refuses one that has another id, a field it does not know or an address outside the id's own release. It unpacks the program, compares its size and SHA-256 with the record, and puts it in place in one step, with the record beside it. Two sessions that start together each write a whole file. It then has the system write the file to the disk, and runs the build once, because a Bun for musl or for older processors has the same version and still cannot run it. Only then does it leave an empty `.ok` file. Its name covers the size and time of the build and of Bun, and the launcher uses no build without it. An `aot/` folder that is a link is refused.

**Damage that keeps the size and the time** is not seen at a start, because reading the whole build each time would cost too much. Each `session-start` compares the content with the stored record in the background instead, which needs no network. When it does not match, the `.ok` file goes first, so the plugin is back on JavaScript even without a network, and then the build is downloaded again. Until that check, hooks and commands can fail.

**When it does not work**, everything still runs as JavaScript. To see the reason, run the download by hand:

```sh
bun "<plugin>/scripts/aot-fetch.js" "<data folder>/aot"
```

## Turn it off

`HOLYAGENT_AOT=off` keeps every process that has it on JavaScript, and nothing is downloaded. Upper and lower case and spaces around it do not matter, and any other value leaves the builds on. To set it for every session, put it under `env` in Claude Code's `~/.claude/settings.json`. A build that is already there stays; delete the `aot/` folder to remove it.

## How a build is published

A push to `dev` or `main` that changes the scripts builds, records and publishes by itself, in about the time of a compile. There is nothing to commit. Until it is done, and when it fails, the plugin runs as JavaScript.

**`dev` and `main` are the branches the plugin is installed from**, so a build exists for each version people run. A change that is only on `next` gets its build when it reaches one of them. A release usually has the scripts `dev` had, so the run on `main` finds the build and stops.

**Runs do not get in each other's way.** When two runs do record the same id, GitHub refuses the second tag and that run uses the first record.

**When a run stops halfway, rerun it.** It keeps the record that is there and uploads only the programs that are missing or damaged, after comparing its own with the record. The same JavaScript gives the same bytes on the same system, so they normally match. If they do not, the run fails and uploads nothing: rerun the `release` job of the run that made the record, whose files GitHub keeps for 90 days unless the repository sets another time. The message of the tag's commit names that run.

## Who can publish a build, and what you trust

- **The workflow**, on the protected branches `dev` and `main` only. So whoever can merge there, or into `next`, which `dev` follows, decides what is built, as they decide what the plugin's scripts are. The job that publishes runs no code of the repository.
- **The [reconcile App](development.md#set-up-the-reconcile-app).** Only it can create the tag of a build, and only `dev` and `main` get its key. An id can be worked out as soon as its scripts are in a pull request, but write access to the repository cannot take its tag first. It takes the App's key or a merge into one of those branches, which leaves a pull request to see but [needs no review today](development.md#what-you-trust-with-it).
- **GitHub**, which runs the workflow, keeps the tag rules and serves the files. Administrators of the repository can change those rules.

To check a published build, make it again on the same system from the same commit:

```sh
bun scripts/aot.ts source <folder>
bun scripts/aot.ts compile <folder>
```

Then compare the checksum in `<folder>/<system>.json` with `git show holyagent-aot-<id>:builds.json`, after `git fetch --tags`.
