# T3 Code and Pi

Use this route for T3 Code with Pi as its backend. Follow the [published-version quickstart](../guide/usage.md#install) for prerequisites and package installation. Open T3 Code once so it initializes its settings. Verify that it can find the same compatible Pi as the terminal. Do not treat a standalone Pi session as a T3 thread.

Preview the explicitly selected target and scope. For the usual user-scope installation:

```sh
holyagent setup pi --scope user --non-interactive --dry-run
```

Show which Pi and T3 settings the plan would touch. Apply the same command without `--dry-run` only if those writes and required registration are within the user's choice. Keep existing providers, startup choices and optional preferences unless the user asks to change them. Do not replace a different HolyAgent registration or start an optional browser, device setup or sign-in without its own authorization. See [Pi installation and scope](../pi/installation.md) and [setup capabilities](../guide/setup-surfaces.md). Setup also takes `--telemetry true|false`, `--telemetry-remote create|<url>|none` and `--telemetry-autosync true|false`; an omitted flag leaves the setting as it is, and the terminal setup asks the three choices once after the review applies ([Telemetry](../guide/telemetry.md#choosing-at-setup)).

After an authorized apply, follow the quickstart to restart T3 Code and open a new thread using Pi. Verify HolyAgent in that thread. If access, authentication or startup cannot be verified, report the specific step that remains. A working Pi binary or a green doctor result alone is not activation.
