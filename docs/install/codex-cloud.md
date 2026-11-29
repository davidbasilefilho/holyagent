# Managed Codex Cloud

Take this route when the host identifies the task as managed Codex Cloud. Do not ask which harness
to use or run local Codex, Pi or Claude setup. Do not edit project `AGENTS.md` or modify workspace
access to make a missing integration appear. Keep installation, native loading and runtime use as
separate checks.

## Prepare the published environment

Publishing captures the prepared filesystem for new tasks. Use the **Install script** to prepare
an exact approved npm version. The **Start skill** describes service readiness checks. It does not
register a plugin or imply that repository or plugin skills were loaded. A task already running
keeps its own state. Neither a successful install nor Publish is a native activation receipt.
[Cloud environment setup](https://learn.chatgpt.com/docs/environments/cloud-environments#customize-installation-and-startup)

For an existing private environment, use **Settings → Codex Cloud → Environments → Edit** on
that environment. Keep its current access, and republish only that setup. The commands below prepare
the CLI and a versioned import ZIP together, outside the Codex profile. Set `HOLYAGENT_VERSION`
to an exact published version containing the archive-reuse feature. The setup needs Node, npm and
Bun on PATH. Use the absolute launcher paths in the checks so they work in a new shell.

```sh
set -eu
version="${HOLYAGENT_VERSION:?Set an exact approved holyagent version}"
printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'
prefix="/workspace/.holyagent-cloud/releases/$version"
umask 077
mkdir -p "$prefix"
if [ ! -x "$prefix/bin/holyagent-cli" ]; then
  test ! -e "$prefix/empty.npmrc" && test ! -L "$prefix/empty.npmrc" || exit 1
  npm install --global --prefix "$prefix" --ignore-scripts --no-audit --no-fund \
    --userconfig=/dev/null --globalconfig="$prefix/empty.npmrc" \
    --registry=https://registry.npmjs.org "holyagent@$version"
fi
test "$("$prefix/bin/holyagent" --version)" = "$version"
test "$("$prefix/bin/holyagent-cli" --version)" = "version: $version"
"$prefix/bin/holyagent-cli" setup codex cloud \
  --output "$prefix/holyagent-cloud.zip" --reuse-identical
```

Save the exact version, ZIP SHA-256 and skill names from the local receipt. The same version and
private directory can be prepared again. The exporter reuses identical bytes and refuses differing
contents or an aliased destination rather than replacing it. This step stays local and never
registers a plugin.

After Publish, start an authorized new task from the **named published environment**. Verify the
same absolute CLI's `--version` and run the export command with both `--dry-run` and
`--reuse-identical`. Require `diskArchive: verified-identical` and the same SHA-256. An absent
archive means the prepared files did not carry over. This can be a filesystem readiness check for
the Start skill, but it is not a native plugin check and should not reinstall anything.

## Find the private plugin through the target account

1. In the intended account, inspect **Plugins → Personal** and **Installed**, if available. Use
   an existing exact private HolyAgent only if its identity and version can be verified.
   **Created by me** and **Shared with me** describe personal availability. Plugin Creator can
   create a private plugin where enabled, but its documented Chat/Work creation path does not
   import a specific release ZIP or establish managed Cloud support. Do not treat a recreation
   of the instructions as the exact HolyAgent release.
   [Personal plugin directory](https://learn.chatgpt.com/docs/plugins#universal-plugin-directory)
   · [Private creation](https://learn.chatgpt.com/docs/build-plugins#create-a-plugin-from-scratch)
2. Where eligible, a workspace owner or admin can upload the exact ZIP through
   **Admin console → Plugins → Add → Upload plugin**. Keep access private or limited to the
   intended eligible role when the interface supports it. GitHub marketplace import and sync is
   a different administrator path, for a configured marketplace source. An eligible **Installed**
   policy can persist installation for that role, but does not prove that the Cloud launcher
   selects or loads it. If the account offers no exact private import, stop at that blocker.
   [Upload and installation policies](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt)

## Verify native use in the published task

In Codex desktop, choose **Work in → Cloud → the named published environment**. For a persistent
installation, first test whether the fresh task receives HolyAgent **without** adding it in the
composer. If it is absent and the task launcher offers **Sources → Use plugins**, select the
exact private HolyAgent and verify a new task with that selection. A pass only with selection
means the installation can persist, but selection was still needed for that task.

1. Before manually opening any skill file, obtain the task's native skill inventory or load
   trace. Require the plugin identity, exact version and three bundled skills
   (`holyagent-workflow`, `hillclimb-iteration` and `instruction-writing`). Separate a plugin
   entry from any repository entry with the same name. If the host cannot show the version or
   origin, report it as unverified.
2. Exercise one small read-only task using the native workflow. For example, compare two
   available results against a stated criterion, report evidence or the gap for each, and
   make no changes. Report the native evidence and observed behavior separately.
3. Test any additional runtime capability separately. This portable plugin contains guidance
   skills only, not hooks, local profiles, a launcher or host permission changes. A nested
   Codex process, a local marketplace, an export ZIP or reading a skill manually cannot pass
   the managed runtime check.

If the target launcher, account or native receipt is unavailable, name the missing control and
stop that part of setup. Do not broaden access or claim the environment will activate it later.
[Codex plugin selection](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt#use-a-plugin)

## Working in the HolyAgent repository

The HolyAgent checkout also exposes these three skills in `.agents/skills/`, Codex's repository
skill location. The build generates them from the same sources as the plugin. This route is scoped
to the checked-out repository and revision when the host supports discovery. Record that revision
and the repository origin if those entries appear. Repository entries do not prove native loading
of the workspace or Personal plugin, even if their bytes match.
[Repository skills](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

## Optional agent internet access

Reuse a published environment or create a private reusable one for the approved repositories. The package channel, networking, repositories and sharing are operator choices, not questions for the installer. Keep **Who can use** set to **Only me** unless you intend to share. Configure domain-scoped **HTTP secrets** only when an authenticated service actually needs them. A secret can also allow its domains, so include those hosts when reviewing outbound access.

For greater autonomy in an appropriately scoped environment, we recommend opting into full public internet access if policy permits. Open **Settings → Codex Cloud → Environments**, edit the intended environment, and in **Networks → Public internet access** turn on **Enable all public internet access**. This can help the agent fetch dependencies, documentation and tools. It disables the narrower controls. For a lower-risk alternative, leave full access off and allow only what the work needs with **Enable package manager domains** and **Additional allowed domains**. [Current Cloud network controls](https://learn.chatgpt.com/docs/environments/cloud-environments#connect-to-services)

Broader access increases exposure to prompt injection from untrusted pages or package instructions, malicious or compromised dependencies, and outbound leakage of code or secrets. Keep secrets out of general agent access and review fetched content and package changes. Save the environment and test during setup, publish or republish it, then verify access in a new task. A successful setup request does not prove the agent can reach that destination at runtime. Workspace Agent Security still applies. Network access is not plugin activation. [Network security](https://learn.chatgpt.com/docs/agent-approvals-security#network-access)

**Legacy Codex Cloud** has separate controls. Setup scripts have internet access, and agent runtime access is off by default. In that surface, turn agent internet access on for the environment and select **All (unrestricted)** only if needed and allowed. Prefer an allowlist and restricted HTTP methods there. Those legacy controls are not the current environment's switches. [Legacy internet settings](https://learn.chatgpt.com/docs/cloud/internet-access#configuring-agent-internet-access)
