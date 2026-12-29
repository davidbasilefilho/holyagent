# lease

The line in which the heavy work of every session waits its turn on a machine. The folder, its files and its rules are
the ones every version of HolyAgent uses, so jobs of this package and of the TypeScript version respect each other.

```blood
let folder = std.sys.Env.var("PWD") ?? "/"
let call = lease.Call {
    command: ["cargo", "test"], folder, request: lease.Request { minutes: .Some(4.0) },
    from: lease.conversation_of(folder, session), has_input: true, variables: [("NO_COLOR", "1")],
}
let outcome = lease.run(call, { why => std.sys.Stdio.eprintln("holyagent: $why") })?   // waits, runs, gives the slot back
```

A `main` provides `lease.System` beside `std.sys.Host`, and its package has `ffi: Ffi {}` and
`Dep { name: "lease", allow_ffi: true }`.

## Running

| Function                  | Does                                                                          |
| ------------------------- | ----------------------------------------------------------------------------- |
| `run(call, on_wait)`      | Waits for a slot, runs the command under the ceiling and answers how it ended |
| `job_name(command)`       | The command as the others in line see it                                      |
| `last_took(directory, …)` | What a command took in a folder the last time                                 |

`run` fails with `NoStart` when the program cannot start, which a shell calls `NO_START`, with `Lost` when the system does
not say how a started one goes, and with `IoError` only while nothing has started and no slot is held. SIGINT, SIGTERM
and SIGHUP end the command with all it started, which is the outcome `Stopped`; `outcome.code()` is the exit code of
either. A command that starts in another one's slot runs under that slot.

A job that waits sleeps until a file of the folder comes or goes. Every 5 seconds it shows that it is alive, and looks
whether another died, which nothing announces.

## The line

| Function                             | Does                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `line_folder()`                      | The folder of this user's line, `directory` below                       |
| `read_line(directory)`               | The jobs that run, and those that wait in the order of service          |
| `busy_under(holders)`                | How many cores each job in a slot used while it watched for a second    |
| `order_line(directory, ids, said)`   | Puts jobs first because the person said so; answers the ids not in line |
| `reserve_turn(directory, folder, …)` | Keeps a turn for the work a folder prepares                             |
| `cancel_turn(directory, folder)`     | Gives it back                                                           |
| `conversation_of(folder, session)`   | The repository and the session a job is from, by keys that show neither |

## The machine

`read_machine()` gives the cores, the memory, the wait for the disk and the graphics cards, with the slots that follow.
A wait asks the service `Machine` for the same figures, so a test can give it a machine of its own.

The ceiling on memory and processes (`ceiling.blood`) exists only on Linux, in a session that the user's systemd
started. What else a system has alone is in `linux.blood` and `macos.blood`.

`tests/both.test.ts` runs jobs of both versions in one folder.
