# npm publishing

Merging publishes. A merge into `main` puts a stable release on npm, and a merge into `next` or `dev` puts a development version there. You never run a publish command. This page is for setting that up, for knowing what to do when a publication fails, and for turning on previews of open pull requests.

Two packages are public, always at the same version:

- **`holyagent`**, packed from `packages/integrations/pi/dist`. It expects Pi's own packages from the user's Pi installation, and everything else it needs is bundled.
- **`pi-holyagent-skills`**, the standalone skills for Pi with no extension, agents or CLI, packed from `packages/integrations/pi/dist-standalone`.

The workspace root is private, and the internal packages are never published.

## The channels

| Channel     | Workflow     | Environment  | Runs on                                                  | Writes npm tags                        |
| ----------- | ------------ | ------------ | -------------------------------------------------------- | -------------------------------------- |
| stable      | `stable.yml` | `npm-stable` | push to protected `main`                                 | `latest`                               |
| next        | `dev.yml`    | `npm-dev`    | push to protected `next`                                 | `next`                                 |
| development | `dev.yml`    | `npm-dev`    | push to protected `dev`                                  | `dev`                                  |
| PR previews | `pr.yml`     | `npm-pr`     | push to protected `dev`, a schedule, or by hand on `dev` | `pr-<number>`, temporary `pr-staged-*` |

`bunx holyagent setup` uses `latest`, and `bunx holyagent@next setup` uses the coming release while it is being finished, and `bunx holyagent@dev setup` uses the one after it. While both branches are the same commit, each still gets a version of its own. `next` and `dev` share one workflow and one environment, because npm knows a publisher by those two names, so a new branch needs no change on npm. While a new commit is still being checked and published, npm shows the previous one, so compare the Git SHA in the version before you test a change.

A version of `next` or `dev` carries the commit's UTC time and short SHA. Other branches run validation but publish nothing, pull requests have no permission to publish, and a pushed tag starts none of these workflows.

## Set it up

An administrator of the repository and of the npm packages does this once. The repository's code cannot. Do it before these workflows reach `next`, `dev` or `main`, because the first push there already publishes through them.

1. **Create the three GitHub environments** and limit the branches that may deploy to them, with no tags. Naming an environment in a workflow does not limit its branches.

   | Environment  | Allowed branches           |
   | ------------ | -------------------------- |
   | `npm-stable` | protected `main`           |
   | `npm-dev`    | protected `dev` and `next` |
   | `npm-pr`     | protected `dev` and `main` |

2. **Check the branch rulesets** of `main`, `next` and `dev`, and who may bypass them.
3. **Add six trusted publishers on npm**: one per workflow for each of the two packages. Use owner `davidbasilefilho`, repository `holyagent`, and the channel's workflow file and environment. A package can have up to 10.
4. **Set what each publisher may do.** Give `stable.yml` and `dev.yml` only **Allow npm publish**. `pr.yml` also needs **Allow npm dist-tag**.
5. **Check the real settings** on GitHub and npm before you publish. Passing tests do not prove that the registry grants the writes. Do not use `npm whoami` or a real change to find out.

Never add an npm token. Each workflow proves who it is with OIDC, and gives that permission only to its npm job.

npm cannot edit a trusted publisher. If you rename a workflow or an environment, add a new publisher and delete the old one. If the old `publish.yml` and `npm-preview.yml` publishers and the `npm` and `npm-preview` environments still exist, keep them until a push has published through the new ones.

## What happens on a push

1. `stable.yml` or `dev.yml` runs `validation.yml`. It skips the jobs when a pull request already tested the same files ([Reusing a validated tree](development.md#reusing-a-validated-tree)).
2. It packs both packages with `bun pm pack` and checks the repository named in each one against the provenance repository and its own folder.
3. It looks for the version's GitHub tag. No tag, or one on this very commit, is fine. A tag on another commit, or a failed lookup, stops the publication.
4. It publishes `pi-holyagent-skills` and then `holyagent`.
5. A second job creates the GitHub release from the same `holyagent` file. A stable release also attaches the skills package.

If npm fails, no GitHub release is made.

The [reconcile workflow](development.md#reconciling-after-a-squash) publishes nothing and cannot block a publication. Its merge of `main` into `next` reaches `dev` as a push like any other, though, so `dev.yml` publishes a development version for it with the same files as before.

## When a publication fails

A published version can never be replaced. Find out what reached npm before you try again. If npm has a stable version and GitHub has no release for it, someone authorized has to resolve that by hand. A development version usually repairs itself, as described below.

**Stable.** A rerun refuses any version of `holyagent` that already exists. The skills package goes first because a rerun can accept it: it only has to hold the exact same bytes, or be a staged version that turns out to hold them once npm lists it.

**Development.** You can rerun `dev.yml` when the exact version is already public, or when npm answered the publish with that exact staged version. The rerun watches npm without moving a tag, waits for the version to appear on `dev`, and checks the rebuilt bytes and npm's signed provenance against the official workflow and commit. It stops when:

- something else holds the version, the bytes differ or a lookup fails;
- `dev` points to a commit that is neither this one nor a later one built on it;
- `dev` already has a build made after this one. The version can no longer reach the channel, so the run fails at once instead of waiting.

The two packages go out one right after the other, `holyagent` last, and the run then waits once until npm shows both on `dev`. npm takes a few minutes to show a new version, so waiting after each would double the time.

**A missing development release repairs itself.** What follows says `dev` and holds for `next` in the same way. The next push to `dev` also looks at the version right before it. If that one is on npm but its GitHub release is incomplete, the run rebuilds the package from the same Git tree, with no lifecycle scripts or credentials. It checks the bytes against npm and the original validation runs, then creates only the missing tag, prerelease or file. It never replaces a tag or a file that differs, never touches npm or `dev`, and cannot make a stable release. A version that was never published and has no tag is left alone.

A failure in that repair is reported and does not stop the current publication. The repair needs byte-identical packages, so it refuses to act after a change to the packaging tool. It also refuses a version published by the old `publish.yml`, so the last one of those must have its tag, prerelease and file before you switch.

### When `dev` moves during a run

A publication takes minutes, and another merge can land meanwhile. What happens depends on whether this run has already written a package:

- **Nothing written yet.** The run ends as superseded, which is not a failure. It publishes nothing and leaves the channel to the newer run.
- **Something written.** The run finishes: the second package, the publish step and both release checks. The newer run waits behind it in the `dev` concurrency group and publishes next, so the channel only moves forward.

Both need the new head of `dev` to contain this commit. Any other head, or one that cannot be compared, fails the run.

Only a write this run made counts. The first `npm publish` records `written=true` in the step's output, and the second reads it. A rerun that finds the skills package already published or staged by an earlier attempt has written nothing itself, so it can still end as superseded. npm does not show a staged version until it lists it. After such a rerun of a failed publication, look at the `dev` tag yourself.

## Previews of pull requests

> [!WARNING]
> A preview is built from an unreviewed, unmerged pull request. Passing CI is not human review, and the package runs with your own permissions. Install one only to test that pull request, after reading its diff, in a throwaway environment or project and never with production credentials. Installing it means accepting these risks.

Once previews are on, `bunx holyagent@pr-172 setup` installs the checked current head of pull request 172. If that pull request has no valid preview, the command fails. It never falls back to another one, and there is no tag for "the newest pull request".

### Which pull requests get one

It is automatic, with no approval for each one. A pull request has a preview only while all of this is true:

- it targets protected `main` or `dev`, comes from this repository and is not a draft;
- its current head passed validation against the current base;
- it does not change the files that control CI and releases: the workflows, release controls, package manifests, mise configuration and lockfiles, and the Bun configuration and environment files that load by themselves. A green result from a changed control file never earns a preview.

Otherwise it has no tag. Closing it or making it a draft removes the tag. A new push removes it until the new head is checked. Opening it again reuses the earlier package only if the bytes are identical and the pull request still qualifies.

A pull request whose latest validation run skipped jobs, such as an edit of its title, has no preview until the next push.

### Turn previews on

The job in `.github/workflows/pr.yml` does nothing until the repository variable `NPM_PREVIEW_ENABLED` is `true`. Before you set it:

1. Check that the `npm-pr` environment accepts only protected `dev` and `main`, with no tags. A check inside the workflow does not replace that.
2. Make sure the workflow is on `main`. GitHub runs a schedule only from the default branch.
3. Add the `pr.yml` trusted publisher to both packages, with **Allow npm publish** and **Allow npm dist-tag**. npm drops a publisher that is not used within two days, so do this shortly before the first publish.

npm cannot limit those permissions to certain tags, so the code that publishes has to stay within the preview tags. If your organization requires an approval for every run, leave previews off until someone authorized decides.

The job runs on every push to `dev` and twice an hour, to pick up CI results, force pushes and closed pull requests. The schedule starts from `main` and checks out the current `dev`, and it can be [late](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Starting it by hand is only for recovery.

Changing npm tags through OIDC needs npm CLI 11.21.0 or newer on the 11 line, or 12.2.0 or newer on the 12 line ([npm's documentation](https://docs.npmjs.com/trusted-publishers/#managing-dist-tags-with-trusted-publishing)). The job downloads the exact version in `NPM_CLI_VERSION` and compares it with `NPM_CLI_SHA512` before use. `mise run deps:update` moves both.

### See what it would do

Two commands print the plan and change nothing:

```sh
bun scripts/npm-preview-live.ts                          # reads GitHub, npm and your local Git objects
bun scripts/npm-preview.ts <complete-evidence.json>      # works on a snapshot you already have
```

Run the first from the protected `dev` checkout, with the commits already fetched, because it fetches nothing. You can set `GH_TOKEN`, which goes only to GitHub reads. A snapshot written by hand is neither permission nor proof.

### How a preview is kept safe

**The code that publishes is always the protected `dev` code.** It never checks out or runs anything from the pull request: no hooks, dependency scripts or package lifecycle, and no artifact or input that comes from the pull request. `packPreview` reads the generated package straight from Git's objects, with limits on size, and refuses symbolic links, path aliases and unknown manifest fields. npm runs outside the checkout with lifecycle scripts off, and gets no npm configuration, token or GitHub credential.

**The validation must be the official one.** The latest official run for that pull request has to match the repository, pull request, commit, base and attempt, with every required job successful. A workflow or status that merely has the same name does not count. The run also needs one successful `preview-evidence` job. GitHub fills that job's name with the repository id, the pull request number, the base ref and SHA, the candidate's repository id and its head SHA. The job has no permissions, no checkout and no input from the candidate, so the name ties the run to the event. A run without it cannot qualify. A newer run of another pull request is ignored, but a newer run that cannot be tied to one blocks an older success. When the base moves, a new validation is needed.

**Publishing takes two steps.** The packages first go out under a temporary `pr-staged-<number>-<sha>` tag, and their bytes are checked. The `pr-<number>` tag moves only after that, on both packages, once both hold the exact bytes. Then the temporary tag is removed. The version contains the pull request number, the UTC time and the full SHA. An existing version is reused only when its SHA-512 matches, and a difference stops the publication.

**Everything is read again around each write.** The job works out its plan from complete, fresh evidence before every write and reads npm again after it. If part of the evidence is missing it does nothing, cleanup included. It touches only `pr-<number>` and the temporary tags. It removes a stray `pr` tag but never writes one, and any other unknown tag stops it. It never touches `latest` or `dev`.

GitHub and npm cannot change together, so a tag can be wrong for a moment, for example when someone pushes between the last check and the write, or when a run stops after the first of the two packages. The next run corrects it. If a write was only partly done, find out why before you retry.
