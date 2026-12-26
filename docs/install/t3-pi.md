# T3 Code with Pi

Use this guide when you work in T3 Code and want Pi behind it. T3 Code is where you talk to HolyAgent. Pi runs the models. A Pi session on its own is not a T3 thread.

## Install

1. Follow the [quickstart](../guide/usage.md#t3-code-with-pi) for what you need and for the package. Open T3 Code once, so it creates its settings, and check that it finds the same compatible Pi as your terminal.
2. See what setup would change. For your user, which is the usual choice:

   ```sh
   holyagent setup pi --scope user --non-interactive --dry-run
   ```

3. Read which Pi and T3 settings the plan touches. If you agree with them, run the same command without `--dry-run`.
4. Restart T3 Code and open a new thread with Pi. Check that HolyAgent answers in that thread.

A working `pi` or a green `holyagent doctor` does not prove that last step. If access, sign-in or startup cannot be checked, say exactly which one is left.

## What setup should leave alone

Setup keeps the providers, starting choices and optional preferences you already have. An agent that installs for you follows the same rule. It needs your word before it replaces another HolyAgent registration, or starts a browser, a device setup or a sign-in.

Read more about [Pi installation and scopes](../pi/installation.md), and about [browser and desktop control](../guide/setup-surfaces.md).

## Telemetry

HolyAgent records its own runs on your machine. The terminal setup asks three questions about it, once, after you apply. You can answer with flags instead: `--telemetry true|false`, `--telemetry-remote create|<url>|none` and `--telemetry-autosync true|false`. A flag you leave out changes nothing ([Telemetry](../guide/telemetry.md#choosing-at-setup)).
