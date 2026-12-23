# The bash tool on just-bash

On Pi, HolyAgent runs the `bash` tool on [just-bash](https://github.com/vercel-labs/just-bash), a shell written in TypeScript, instead of a real `bash`. Common commands such as `grep`, `sed` and `jq` run inside it. Everything else, such as `git`, `bun` or `gh`, runs the real program on your machine.

The gain is one shell that behaves the same on Linux, macOS and Windows, so a Windows machine without Git Bash needs nothing extra. The root and every specialist use it, with any model provider.

## Turn it on or off

It is on by default. To change it:

```sh
holyagent setup --just-bash true
holyagent setup --just-bash false
```

This sets `pi.features.justBash`. The capability installs nothing, and needs no display. The shell runs on Bun when HolyAgent finds one, and otherwise on the Node that runs Pi.

With it off, Pi's own `bash` tool is untouched and uses its own settings (`shellPath`, `shellCommandPrefix`), which do not apply while just-bash is on. Your own `!` command in Pi never goes through just-bash.

## Which program runs

- **just-bash's own commands come first.** `rg`, `grep`, `sed`, `awk`, `jq`, `find`, `ls`, `xargs`, `tar`, `diff` and the others it implements run inside the shell. To reach your machine's version, write `host-<name>`, for example `host-cat`.
- **`node` and `sqlite3` are the exceptions.** Your machine's programs run, because just-bash's versions cannot do the job here. Without a `node` on the machine you get just-bash's refusal, which tells you to use `js-exec`.
- **Every other name is looked up on your machine**, first in the call's `PATH`, then in Bun's install folder (`BUN_INSTALL`, `~/.bun/bin`), `~/.local/bin`, mise's shims, cargo's `bin`, Homebrew, the `cmd` folder of Git for Windows and the system folders. So the tools are still found when a desktop app starts Pi with a short `PATH`.
- **A program given by path runs on your machine**, such as `./target/debug/app` or `node_modules/.bin/tsc`. So does one in a folder you add with `export PATH=$PWD/bin:$PATH`.
- **Shell scripts run inside the shell**, with or without a `#!` line for `sh`, `bash`, `dash` or `ash`. A file with a `#!` line for something else, or a binary, runs on your machine.

### Running TypeScript

`js-exec` runs code without a project around it. It reads inline code (`js-exec -c '...'`) and standard input as TypeScript first, and falls back to plain JavaScript when TypeScript cannot parse it. For a file, `.ts` and `.mts` mean TypeScript.

Bun compiles enums, parameter properties and namespaces, and so does Node 22.13 to 25. Node 26 only strips types and refuses those three.

## What carries over between calls

The working folder and the variables a call sets stay for the next call, as in a terminal, exported or not. A changed `PATH` stays too. This lasts as long as Pi passes the same folder.

- **A call that runs `exit` keeps its state too.** An `exit` in a subshell or a command substitution ends only that subshell, as in bash.
- **Variables a function made `local` do not stay.** The same goes for `declare` without `-g` inside a function. After an `exit` in a function, a name declared that way anywhere in the command goes back to the value it had when the call started.
- **Calls that overlap do not erase each other's work.** Each adds only what it changed, and one that stayed in its folder does not undo another's `cd`.

## Stopping a command

Cancelling, or reaching the tool's timeout, kills the command and everything it started, even an endless loop. The shell's own limits on commands, loops and JavaScript time are raised, so only Pi's timeout or your cancel ends a call.

Each call starts a process of its own, which costs about 100 ms.

## Billion Context's guardrails

Billion Context, HolyAgent's context compression, puts three limits on `bash`: a 60 s timeout for a call that names none, a 50 KB cap on a result, and a breaker for repeated calls, which watches every tool. While just-bash is on, HolyAgent turns all three off, in two places:

| Where       | What                                                                                                | Who sets it                                    |
| ----------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Environment | `BILI_GUARDRAIL_BASH_TIMEOUT=0`, `BILI_GUARDRAIL_MAX_OUTPUT_BYTES=0`, `BILI_GUARDRAIL_REPETITION=0` | the extension, for the Pi process              |
| Its file    | `guardrails.bashTimeout`, `guardrails.maxOutputBytes`, `guardrails.repetition`                      | `holyagent setup`, while Billion Context is on |

A value you set yourself stays, in both places. When both are present the environment wins. Both are needed because Billion Context may load before the extension has set the variables.

When you turn just-bash, Billion Context or the whole Pi integration (`pi.enable`) off, the next `holyagent setup` takes those keys out of the file again. It removes only what it wrote and you have not changed, and names a changed one in its output.

## Details that may surprise you

**Output order.** A host program that is the whole command streams its output as it arrives. In a pipe or a list the output comes when the command ends. If only host programs wrote it, standard output and standard error keep the order they arrived in, also with `2>&1`. Otherwise you get all of standard output and then all of standard error.

**`/dev/null`.** Writing to it discards the output and reading it gives nothing, as you would expect. The shell answers this itself and never touches your real device, whatever path or link leads there. Removing, moving, replacing or linking it fails, and so does removing or moving `/dev`. This protects only the shell's own file commands: a program on your machine, such as `/usr/bin/rm`, bypasses it.

**Windows paths.** Each drive is a folder of the shell, so `C:\proj` is `/c/proj` in `pwd` and `$PATH`. Host programs get Windows paths back in their folder and arguments. A program is a file with a `PATHEXT` extension, named without it.

**`.cmd` and `.bat` files.** They start through `cmd.exe /d /s /c call <file> <args>`. An argument is refused if it holds `"`, `%`, `^`, `!` or a control character, or a `cmd.exe` operator when it has no space.

**Archives and network.** `xz` and `zstd` archives are reported as unsupported, and the shell itself has no network access.

## How it works inside

This part is for people working on HolyAgent. The code is in `packages/runtime/src/pi/bash/` and `packages/integrations/pi/src/bash.ts`.

**The process.** Pi runs on Node, and the shell runs in its own process so that a cancel can kill it. For each call the extension starts the package's `scripts/just-bash.js` with no env file and the empty Bun config ([development.md](../maintain/development.md#code-that-runs-on-node) covers the Node case). It writes one JSON line to standard input with the command, the folder and the environment. It reads one JSON line per frame back: base64 output chunks, then the exit code and the state. A kill takes the process group on POSIX and uses `taskkill /T` on Windows. Pi's contract holds: an abort rejects with `aborted`, a timeout with `timeout:<seconds>`, and a missing folder with Pi's own message.

**The tool.** The extension registers it when a session's config says the capability is on, not at load. It is Pi's own `bash` definition (schema, truncation, rendering) with this shell's operations and a few guideline lines for the model.

**State after `exit`.** just-bash drops the state of a run that `exit` ends, and has no `trap ... EXIT`. So each `exit` in the command first calls a small command that records the state and passes `$?` on, and a final call marks a script that ran to its end. The recorder compares `$$` with `$BASHPID`, so a subshell records nothing. A command without `exit` is not changed.

**Files and programs.** The shell sees the real disk through `ReadWriteFs`. Its `/usr/bin` and `/bin` are in-memory folders with one stub per command, because just-bash resolves a command only from there. They come first in the shell's `PATH`, and are left out of what a host program or `$PATH` shows. When just-bash is about to run a file as a script, the file system answers with a one-line script that calls `holyagent-run`, which starts the real file. It recognises that moment by the order of the calls (`exists`, `stat`, read), so `cat ./bin` still prints the file's real bytes. A binary is a file with a NUL byte in its first 4 KB. On Windows, a file with a `PATHEXT` extension is always the machine's, and `stat` reports the execute bit for it.

**Search folders.** Beyond the call's `PATH`, they come from `HOME`, `BUN_INSTALL`, `MISE_DATA_DIR`, `LOCALAPPDATA` and `APPDATA`, and on Windows `ProgramFiles` and `ProgramW6432` for Git's `Git\cmd` and `LOCALAPPDATA` for a per-user `Programs\Git\cmd`. A relative value is ignored, and so is a relative `PATH` entry.

**The null device.** The shell compares where a path resolves, not how it is spelled, so `/dev//null`, `/proc/self/root/dev/null` and a link to it all count. `chmod` and `utimes` on it are dropped, `cp /dev/null file` makes an empty file, `rm -f /dev/null` fails silently, and `/dev/null/` gives `ENOTDIR`. A link to the device can be removed or moved as a link.

**A wait that woke for nothing.** Under load, just-bash's JavaScript runtime (`run` 2.1.3) can take a late `Atomics.notify` as an answer and stop with "Synchronous bridge entered an invalid request state." after the program's output. `atomics.ts` keeps such a wait going until the value has really changed.

**The dependency.** just-bash is the range `^3.0.0` in `packages/runtime/package.json`. `bun.lock` fixes the release that is bundled, and only `mise run deps:update` moves the range. `scripts/dependency-ranges.test.ts` refuses an exact version. The shell is bundled for Node, which Bun also runs, from `packages/runtime/src/pi/bash/entry.ts` into a file of its own. The bundle leaves out `sql.js`, `undici`, `node-liblzma` and `@mongodb-js/zstd`, so it is the same on every machine and needs nothing beside it.

## Not verified

No Windows machine has run the whole path. Drive mapping, `PATHEXT`, `.cmd` quoting, the execute bit and `taskkill` are covered by tests of their parts and by tests that start real programs. We assume, but have not tested, that Bun quotes the `cmd.exe` arguments the way Node does.

Registering the tool after a session starts rests on Pi's documentation, which says that `registerTool` works then and that a tool with a built-in's name replaces it. No real Pi session was started to confirm it.
