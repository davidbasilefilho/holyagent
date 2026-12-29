# machine

What agents find on this machine: the screen they can use, the agents and their versions, browsers, Chromium builds,
package runners and device toolchains.

```blood
let screen = machine.screen()    // which screen agents use; starts no program
let all = machine.overview()     // everything, with the programs that have to be asked at once
all.text()                       // for a person to read
```

| File                                                           | Has                                                            |
| -------------------------------------------------------------- | -------------------------------------------------------------- |
| `look.blood`                                                   | Files and programs, looked at without a trace and with a limit |
| `screen.blood`                                                 | The screen agents can use, and how                             |
| `agents.blood`, `runners.blood`                                | The coding agents with their versions, and the package runners |
| `browsers.blood`, `linux_browsers.blood`, `mac_browsers.blood` | The browsers of the person                                     |
| `chromium.blood`                                               | The Chromium for a browser without a window                    |
| `android.blood`, `ios.blood`                                   | How far the Android emulator and the iOS simulator are ready   |
| `overview.blood`                                               | Everything at once                                             |

It only looks. A program that is asked has 10 seconds and no input, and is ended with all that it started. A program that
the project brings is never started. What cannot be told is none or `unknown`.

## How a system gives agents a screen

The first of these that is there counts, whatever `DISPLAY` says:

1. An MCP server named `desktop` in the user settings of Claude Code or Codex, as T3 OS has it.
2. Commands: a skill in `~/.agents/skills` or `~/.claude/skills` with `agent-screen: <command>` in its header. The
   systems whose skills do not say so yet are listed in `screen.blood`.
3. The desktop of the person.

Whether that screen works at the moment is not tried. `pkg/core/src/setup/screen.ts` is the same lookup for
doctor and setup in an npm install, where this program may be missing. `tests/both.test.ts` holds both to the same answers.
