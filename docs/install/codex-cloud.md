# Managed Codex Cloud

Take this route when the host identifies the task as managed Codex Cloud. Ask **zero questions**, even if native questions are available. Do not ask which harness to use or whether to change settings. Do not run local Codex, Pi or Claude setup, start another task, or edit project `AGENTS.md`. Do not change workspace policy, network settings or the environment on the user's behalf.

## Verify each stage separately

1. **Export.** If an archive is needed and export is authorized, use the [internal CLI exporter](../agent-cli-output.md#prepare-a-plugin-for-managed-codex-cloud) with a new path in an allowed directory. Check the manifest version and the `skills/<name>/SKILL.md` entries of that exact ZIP. If the exporter is missing or cannot run under current policy, report that prerequisite. A ZIP is not an installed plugin or a native activation receipt.
2. **Workspace availability.** Check whether HolyAgent is already available to the intended account through the supported Plugins interface. If it needs import, an authorized workspace owner or admin can use **Admin Console → Plugins → Add → Upload plugin** where offered. Keep access limited to the approved people or groups. If no eligible import or sharing option is available, report that step as blocked rather than switching to a broader install. [Plugin availability and administration](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt)
3. **Native selection and loading.** When the plugin is available, the user installs it through the supported Plugins interface and selects HolyAgent under **Sources → Use plugins** at the start of an authorized managed task, if that picker is offered. Check the native skill inventory or runtime trace of that task against the exact ZIP inventory, before opening any skill file manually. If the picker, plugin or receipt is missing, report native loading as unverified and give the next action as a statement. Do not ask a question or fall back to a local profile. [Use plugins in Codex](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt#use-a-plugin)
4. **Runtime support.** The portable bundle contains skills, not the local launcher, hooks, profiles or permissions. Loading its skills does not prove that agent CLI operations, persistent state, native delegation or other runtime features work in this task. Report those only after exercising them separately on that managed surface. Do not promise a per-task refresh or activation in an already running task.

A standalone Codex process, a local marketplace or manually opened `SKILL.md` files cannot prove native Cloud loading. A custom environment's **Install script** prepares dependencies, and its **Start skill** guides service readiness. Neither registers or selects the HolyAgent plugin. [Cloud environment setup](https://learn.chatgpt.com/docs/environments/cloud-environments#customize-installation-and-startup)

## Working in the HolyAgent repository

The HolyAgent checkout also exposes the owned skill catalog in `.agents/skills/`, Codex's repository
skill location. The build generates them from the same sources as the plugin. This route is scoped
to the checked-out repository and revision. It does not install the npm package or the workspace
plugin, and it does not change an existing task's inventory. When checking a new task, identify
whether a listed skill came from the repository or the selected plugin and record the source
revision or exact plugin version. Report missing inventory as unverified. [Repository skills](https://learn.chatgpt.com/docs/build-skills)

## Optional agent internet access

Reuse a published environment or create a private reusable one for the approved repositories. The package channel, networking, repositories and sharing are operator choices, not questions for the installer. Keep **Who can use** set to **Only me** unless you intend to share. Configure domain-scoped **HTTP secrets** only when an authenticated service actually needs them. A secret can also allow its domains, so include those hosts when reviewing outbound access.

For greater autonomy in an appropriately scoped environment, we recommend opting into full public internet access if policy permits. Open **Settings → Codex Cloud → Environments**, edit the intended environment, and in **Networks → Public internet access** turn on **Enable all public internet access**. This can help the agent fetch dependencies, documentation and tools. It disables the narrower controls. For a lower-risk alternative, leave full access off and allow only what the work needs with **Enable package manager domains** and **Additional allowed domains**. [Current Cloud network controls](https://learn.chatgpt.com/docs/environments/cloud-environments#connect-to-services)

Broader access increases exposure to prompt injection from untrusted pages or package instructions, malicious or compromised dependencies, and outbound leakage of code or secrets. Keep secrets out of general agent access and review fetched content and package changes. Save the environment and test during setup, publish or republish it, then verify access in a new task. A successful setup request does not prove the agent can reach that destination at runtime. Workspace Agent Security still applies. Network access is not plugin activation. [Network security](https://learn.chatgpt.com/docs/agent-approvals-security#network-access)

**Legacy Codex Cloud** has separate controls. Setup scripts have internet access, and agent runtime access is off by default. In that surface, turn agent internet access on for the environment and select **All (unrestricted)** only if needed and allowed. Prefer an allowlist and restricted HTTP methods there. Those legacy controls are not the current environment's switches. [Legacy internet settings](https://learn.chatgpt.com/docs/cloud/internet-access#configuring-agent-internet-access)
