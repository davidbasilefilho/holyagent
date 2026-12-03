# Claude Code

HolyAgent maintains official support for its Claude Code integration. Claude Code itself is built by Anthropic. Use this route for Claude Code locally or in an Anthropic-hosted Claude Code cloud session, not for managed Codex Cloud or the Pi provider in T3 Code.

## Local installation

1. Keep a compatible Claude Code and Bun on PATH. Use Anthropic's [install and update instructions](https://code.claude.com/docs/en/setup) if the host is missing or too old. See [minimum features and versions](../requirements.md#claude-code-version), not the exact version CI happens to test.
2. Choose the intended [Claude scope](../usage.md#install-scopes). For example, use `user` across your projects or `local` only in this repository. Add HolyAgent's marketplace and install the plugin through Claude Code:

   ```sh
   claude plugin marketplace add davidbasilefilho/holyagent
   claude plugin install holyagent@holyagent --scope user
   ```

   This unpinned GitHub marketplace follows the repository's default branch. It does not select an npm dist-tag. Keep a working install and its channel unless the user explicitly chooses to change them. HolyAgent's marketplace is not Anthropic's official marketplace.

3. Review recommended settings in the same scope with `/holyagent:setup --scope user --dry-run` once the plugin is loaded. If the public HolyAgent CLI is already installed, the equivalent settings preview is:

   ```sh
   holyagent setup claude --scope user --non-interactive --dry-run
   ```

   Omit `--dry-run` only when the scoped changes are authorized. Setup fills missing recommendations and preserves existing values, including opt-outs. It does not install the Claude Code plugin or prove that it loaded.

4. To update, use Claude Code's Installed tab to update the plugin or `claude plugin update holyagent@holyagent --scope user` with the original scope. Use its marketplace controls to refresh the listing or opt into auto-update. Start a fresh session when verifying an update. Updating the npm CLI does not update the Claude plugin. [Install scopes and updates](https://code.claude.com/docs/en/plugins/install)

For an explicit local root launch, use `claude --agent holyagent:holyagent` in the selected project after enabling the plugin. Check the startup header. Claude Code deprecates choosing the main agent from a plugin's own settings. HolyAgent preserves that setting for compatible hosts and keeps its SessionStart fallback when Claude starts with the default agent. This does not rewrite your saved agent choice. [Run a session as a named agent](https://code.claude.com/docs/en/sub-agents#use-subagents)

## Claude Code in the cloud

Anthropic documents account-level plugin access for its hosted sessions. If the account permits adding a marketplace, add `davidbasilefilho/holyagent` in [Claude plugin settings](https://claude.ai/customize/plugins), enable HolyAgent there, and start a fresh Claude Code cloud session. An existing local or user-scope installation does not carry over. Repository settings may supply documented project configuration where the session reads them, but a settings entry alone is not an installation receipt. Do not change account or organization controls to get around a disallowed marketplace. [Plugins in cloud sessions](https://code.claude.com/docs/en/plugins/install#cloud-session) · [Cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web)

Use the existing cloud environment's Bun to run the plugin's hooks. Where the session reads the intended settings scope, review `/holyagent:setup --dry-run` from the loaded plugin before applying it. The bundled cloud route does not provision ctx7. Verify documentation-tool readiness separately and report it as unverified if unavailable. A setup script or a project settings file does not by itself enable an account plugin or verify native discovery. Follow the same account marketplace for updates and verify the selected version in a new session.

## Standalone skills

A skill that needs no root agent, CLI or HolyAgent state installs on its own, without the root, its hooks, its settings or the rest of HolyAgent: `hillclimb`, `documentation-lookup`, `web-design`, `mobile-design`, `desktop-design` and `tui-design`. Each is a plugin of the same marketplace with the skill's name:

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install hillclimb@holyagent --scope user
```

Claude loads the skill by its description, and `/hillclimb:hillclimb` invokes it by hand. Install only the ones you want: each installed skill adds its description to every session. The `holyagent` plugin does not need to be installed, and installing it does not install these plugins; the root keeps its own private copies of the same guidance. The other skills (`babysit`, `dev-server`, `evidence-judging`, `instruction-writing`, `performance-iteration`, `state-mode`, `user-busy`, `visual-judging`) depend on the root and are not published on their own. [Which skill is which](../owned-guidance.md#standalone-skills)

## Verify the integration

Check the enabled plugin and its version in the host first. Verify that the new session has the HolyAgent root and a named specialist, that a session hook supplies HolyAgent context, and that the root can load an applicable guide such as `babysit` from the installed plugin. Exercise the applicable feature rather than counting files. HolyAgent ships family-specific Claude guidance and restricts its routing by role. That guidance is not a list of globally exposed native slash skills. Pi routes the shared guides through its own package, and Codex exposes its supported subset through the selected integration. Packaging checks verify shipped instructions, agents and hooks, not native startup or execution in the hosted service.

If the host cannot show a component or an action is blocked, report the missing evidence without switching harnesses. [Plugin components](https://code.claude.com/docs/en/plugins/overview) · [HolyAgent hooks](../hooks.md)
