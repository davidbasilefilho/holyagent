# HolyAgent

HolyAgent gives your coding agent a workflow for direct fixes and larger deliveries. It carries out small, low-risk work directly and coordinates independent specialists when complexity, risk or review warrants it.

Describe what you want. For coordinated work, the root records an Intent, gives specialists scoped Assignments, and checks the result against evidence before accepting it.

HolyAgent maintains official support for its integrations with Claude Code, T3 Code through Pi, and Codex. Each host loads the integration through its own mechanisms.

## How do I install it?

Choose the matching guide in [INSTALL.md](INSTALL.md), including [Claude Code locally or in the cloud](docs/install/claude-code.md), [T3 Code with Pi](docs/install/t3-pi.md), and [native Codex](docs/install/codex-native.md).

For agent-led setup, copy this into your agent:

```text
Install HolyAgent. Detect the environment first and follow only the matching route.

In the HolyAgent checkout, use its local INSTALL.md and keep its guides, helpers and scripts on that checkout's revision. Do not use unrelated checkouts as the source.

Without the HolyAgent checkout, use the exact published version I requested or resolve the requested npm channel once to an exact version. If I did not request a version or channel, resolve the stable version once with npm view holyagent@latest version. If npm cannot query it, read the latest tag at https://registry.npmjs.org/-/package/holyagent/dist-tags. Confirm the matching official GitHub release tag holyagent-VERSION, replacing VERSION with that exact package version, then use https://github.com/davidbasilefilho/holyagent/blob/holyagent-VERSION/INSTALL.md. If that release has no INSTALL.md, use docs/usage.md#install from the same tag only for a supported target. Install holyagent@VERSION and keep follow-up links and scripts on the same release revision. If the version, tag or supported instructions cannot be verified, report the gap instead of switching branches or channels.

For an explicitly requested unpublished Codex Cloud candidate, use the supplied full reviewed commit SHA for INSTALL.md, its guide, helper scripts and the candidate package procedure. Do not resolve the package from latest or dev, and do not follow moving branch links. If the pinned route is missing, stop and report what is unavailable.

Report what you verified and what remains.
```

<details>
<summary>Managed Codex Cloud</summary>

**Quick start**

1. Use a published Cloud environment. If HolyAgent isn't already available, export the skills ZIP with the internal CLI and have an authorized workspace admin import it where supported.
2. In an eligible new managed task, select HolyAgent in **Sources → Use plugins**, if the picker is available.
3. Verify the exact ZIP's skills in the task's native inventory. Export or import alone does not prove loading or runtime support.

**Alternative / configurable setup**

Reuse a published environment or create a private reusable one for the approved repositories. Choose the package channel intentionally, keep **Who can use** private unless you mean to share, and use domain-scoped **HTTP secrets** only for services that need authentication.

For more autonomy in a suitably scoped environment, we recommend **Networks → Public internet access → Enable all public internet access** when policy permits. It broadens access to dependencies, docs and tools, with greater exposure to untrusted content, compromised packages and outbound leakage. Full access disables **Enable package manager domains** and **Additional allowed domains**. Keep full access off and use those narrower controls if you can bound the destinations. Save, publish or republish, then start a new task to verify access.

These are operator choices, not questions for the agent. The [managed Codex Cloud guide](docs/install/codex-cloud.md#optional-agent-internet-access) covers scoped credentials, republishing and runtime checks. Agents take this route without asking questions.

</details>

## Why HolyAgent?

- **It fits the work you have.** From a one-line fix to a stacked multi-PR delivery, through bug hunts, codebase questions, reviews, refactors, UI work and solo or coursework repositories ([docs/usage.md](docs/usage.md#what-it-fits)).
- **A root agent with specialists when needed.** The root handles simple tasks directly and owns the plan and final decision. For complex work, specialists take bounded Assignments with acceptance criteria and evidence.
- **A warm cache, by design.** Prompts put stable material first, specialists are reused while their cache is alive, and the CLI embeds the timing so the model carries none of that reasoning. See [docs/cache-and-workflows.md](docs/cache-and-workflows.md).
- **State outside the conversation.** Intents and Assignments live in `.holyagent/`, so a resumed or compacted session picks up exactly where the work stands, through a small, bounded session-start hook ([docs/hooks.md](docs/hooks.md)).
- **Commits you own.** The internal `holyagent-cli vcs` records commits and pull requests for the project. The Claude integration applies its own authorship rules. [Commit authorship](docs/commit-authorship.md)
- **Opinionated on purpose.** The root and specialists get distinct tools and model routes, with configurable capabilities ([docs/pi/configuration.md](docs/pi/configuration.md)).
- **Every rule has a reason.** The standing decisions and their evidence are written down in [docs/decisions.md](docs/decisions.md), and what the plugin installs and configures is explained in [docs/components.md](docs/components.md).

## Development

The contributing rules and repository pitfalls are in [AGENTS.md](AGENTS.md). The layout, the tooling, the generated plugin and versioning are in [docs/development.md](docs/development.md).

```sh
bun install --frozen-lockfile   # install native mise first; see docs/development.md
bunx --no-install mise install
bunx --no-install mise run build    # regenerate the Claude plugin after changing its sources
bunx --no-install mise run verify   # type-check, lint, format check and tests
```

`mise.toml` is the source of commands, and the repository uses stable Bun plus the locked Oxlint, tsrs and Oxfmt development tools. Commits follow Conventional Commits.

## Special thanks

- [HolyClaude](docs/decisions.md), [HolyCodex](https://github.com/davidbasilefilho/holycodex) and [HolyPi](https://github.com/davidbasilefilho/holypi), the projects that helped shape HolyAgent. A long HolyClaude session was audited to inform its design.
- [t3dotgg/tstack](https://github.com/t3dotgg/tstack), for the inspiration.
- Anthropic's [frontend-design](docs/attributions.md#design-skill-sources) skill, an inspiration for the design skills.
- [Context7](https://context7.com), [Effect](https://effect.website), [Bun](https://bun.sh), [mise](https://mise.jdx.dev), [hk](https://hk.jdx.dev), [TOON](https://toonformat.dev), [acorn](https://github.com/acornjs/acorn), [ripgrep](https://github.com/BurntSushi/ripgrep) and [fd](https://github.com/sharkdp/fd), the software HolyAgent builds with or needs.

The full list, with licenses, is in [docs/attributions.md](docs/attributions.md).

## License

HolyAgent is licensed under the Apache License 2.0. See [LICENSE](LICENSE).
