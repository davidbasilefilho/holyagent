import { councilDecided } from "@holyagent/core/setup/council.ts"
import { INTEGRATION_LABELS, type Integration } from "@holyagent/core/setup/integration.ts"
import { agentScreen, describeScreen } from "@holyagent/core/setup/screen.ts"
import { cloudSetupLine, HISTORY_DAYS, HISTORY_KEY } from "@holyagent/core/setup/settings.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { Effect } from "effect"

import { candidates, councilConfig, memberStatuses, sessionRoot } from "../council/eligibility.ts"
import { type Discovery, discoverTelemetryRepository } from "../telemetry/discover.ts"
import { REPOSITORY_NAME } from "../telemetry/gh.ts"
import {
  CHANNEL_QUESTION,
  COUNCIL_QUESTION,
  effortOverride,
  HISTORY_QUESTION,
  setupGaps,
  TELEMETRY_QUESTION,
} from "./gaps.ts"
import { shellLive } from "./shell.ts"

type Env = Readonly<Record<string, string | undefined>>

/** One question for the person: what to ask, and each answer with the flag that applies it. */
interface Question {
  readonly ask: string
  readonly answers: ReadonlyArray<string>
}

/** What is known about one open item, the questions it needs and what the person must hear. */
interface Item {
  readonly known: ReadonlyArray<string>
  readonly questions: ReadonlyArray<Question>
  readonly tell: ReadonlyArray<string>
}

const MACHINES = (count: number) => (count === 1 ? "another machine" : `${count} other machines`)

/** The facts `gh` gave about the account's telemetry repository, one line each. */
const discoveryFacts = (found: Discovery): ReadonlyArray<string> => {
  switch (found._tag) {
    case "NoGh":
      return [
        "gh is not installed, so no repository was looked up and none can be made until gh is installed and `gh auth login` is run",
      ]
    case "SignedOut":
      return [
        "gh is not signed in to github.com, so no repository was looked up and none can be made until `gh auth login` is run",
      ]
    case "Unavailable":
      return [
        `gh is signed in but could not look up your repository (${found.detail}); treat it as not found`,
      ]
    case "NoRepository":
      return [`gh is signed in as ${found.login}; ${found.login}/${REPOSITORY_NAME} does not exist`]
    case "Found":
      return !found.isPrivate
        ? [
            `${found.slug} exists but is not private, so it is not offered: records are shared only into a private repository`,
          ]
        : found.machines.length === 0
          ? [`${found.slug} exists and is private; no other machine records into it yet`]
          : [
              `${found.slug} exists and is private; ${MACHINES(found.machines.length)} record into it, which means recording is on there and this repository is the remote they share into`,
            ]
  }
}

const SYNC: Question = {
  ask: "Sync the records with the remote in the background (a job on this machine, every 30 minutes by default)?",
  answers: [
    "Yes, sync in the background (recommended): --telemetry-autosync true",
    "No, only when the user runs `holyagent-cli telemetry sync`: --telemetry-autosync false",
  ],
}

const telemetryItem = (found: Discovery, cloud: boolean): Item => {
  const repository = found._tag === "Found" && found.isPrivate ? found : undefined
  const confirmed =
    repository !== undefined && repository.machines.length > 0 ? repository : undefined
  const where: ReadonlyArray<string> = [
    "Nowhere, keep the records on this machine (recommended): no flag",
    ...(repository !== undefined
      ? [
          `Your existing private repository ${repository.slug}: --telemetry-remote ${repository.url}`,
        ]
      : found._tag === "Found"
        ? []
        : [
            `A new private repository in the user's GitHub account, made with gh${found._tag === "NoGh" || found._tag === "SignedOut" ? " (needs gh installed and signed in; setup says so if not)" : ""}: --telemetry-remote create`,
          ]),
    "A git repository the user already has (the user types its URL): --telemetry-remote <url>",
  ]
  const full: ReadonlyArray<Question> = [
    {
      ask: "Record how HolyAgent's own commands and hooks run on this machine?",
      answers: [
        "Yes, record it (recommended): --telemetry true",
        "No, record nothing (skip the other questions): --telemetry false",
      ],
    },
    { ask: "Where should the records be shared?", answers: where },
    { ask: `${SYNC.ask} Ask only when a remote was chosen.`, answers: SYNC.answers },
  ]
  return {
    known: [
      "no telemetry choice is saved (telemetry.enable, telemetry.autosync or a remote); recording is on by default and nothing leaves this machine until a remote is set",
      "a run records the command or hook name, its duration and exit code, for a failed run the name of its error from a fixed list, the HolyAgent version, the harness, the operating system and a random machine id; never messages, arguments, paths, host or user names or content",
      ...discoveryFacts(found),
    ],
    questions:
      confirmed === undefined
        ? full
        : [
            {
              ask: `Record here the same way and share into ${confirmed.slug}, as ${MACHINES(confirmed.machines.length)} already do?`,
              answers: [
                `Yes (recommended): --telemetry true --telemetry-remote ${confirmed.url}; then ask only the sync question below`,
                "No, let the user choose: ask the full questions below",
              ],
            },
            ...full,
          ],
    tell: [
      "records go to a git repository on this machine and leave it only to the remote the user sets, which setup makes private when it makes one",
      ...(cloud
        ? [
            "this is a claude.ai cloud session: its container is lost when the session ends, so the answers are also saved as flags on the claude.ai environment's setup script line, or the next session asks again; a sync from a fresh container needs git push access to the repository",
          ]
        : []),
    ],
  }
}

const channelItem = (): Item => ({
  known: [
    "this is a claude.ai cloud session; the environment's setup line runs as root at every container start, and no release channel is saved, so it runs latest",
  ],
  questions: [
    {
      ask: "Which release should the cloud environment's setup line run, as root, each time a container starts?",
      answers: [
        "latest, the newest stable release (recommended): --channel latest",
        "dev, the newest prerelease: --channel dev",
        "An exact version (the user types it, such as 0.5.0): --channel <version>",
      ],
    },
  ],
  tell: [
    "latest and dev run whatever is published under that tag at that start, so a new release reaches the next session unreviewed, while an exact version never changes",
    "claude.ai syncs the plugin separately, so the plugin and the CLI the line runs can be different releases",
  ],
})

const historyItem = (): Item => ({
  known: [
    `Claude Code deletes a conversation saved on this machine 30 days after it was last used, and no settings file sets another limit (${HISTORY_KEY})`,
    "past conversations are what hillclimb reads to find where agents got stuck, so more history gives it more to learn from",
  ],
  questions: [
    {
      ask: "How long should Claude Code keep your past conversations on this machine?",
      answers: [
        `6 months (recommended): --history-days ${HISTORY_DAYS}`,
        "30 days, as now: --history-days 30",
        "Another number of days (the user says it): --history-days <days>",
      ],
    },
  ],
  tell: [
    "the conversations stay on this machine, in plain text, and take disk space; what was already deleted does not come back",
    "the same limit decides when Claude Code deletes the other files of old sessions, such as file checkpoints",
  ],
})

/** The words of the roles in the council question. */
const ROLE_WORDS =
  "delegate (does an Assignment's work), review (checks work) and opine (helps decide direction)"

const councilItem = (
  eligible: ReadonlyArray<Integration>,
  notOffered: ReadonlyArray<{ readonly integration: Integration; readonly reason: string }>,
): Item => {
  const labels = eligible.map((integration) => INTEGRATION_LABELS[integration])
  return {
    known: [
      `the council is optional and off: it lets the root use the models of other integrations, each run in its own harness on that integration's own subscription, for ${ROLE_WORDS}; a member never becomes root and never dispatches`,
      `can take part now (enabled, logged in and not this session's root): ${eligible.join(", ")}`,
      ...notOffered.map(
        ({ integration, reason }) => `not offered, ${INTEGRATION_LABELS[integration]}: ${reason}`,
      ),
      "a member's model is what its integration has configured for the equivalent role: no model is chosen here",
    ],
    questions: [
      {
        ask: "Should the root be able to use the models of other integrations as a council? It is optional, and nothing runs on another subscription unless the user asks.",
        answers: [
          "No, keep it off (recommended): --council false",
          "Yes, turn it on: --council true, with the members the next question names",
        ],
      },
      {
        ask: `Which may take part, and for which roles? Ask only after a yes. ${ROLE_WORDS}`,
        answers: [
          `${eligible.length === 1 ? labels[0] : `All of ${labels.join(" and ")}`}, every role: --council-members ${eligible.join(",")}`,
          ...(eligible.length > 1
            ? eligible.map(
                (integration) =>
                  `Only ${INTEGRATION_LABELS[integration]}, every role: --council-members ${integration}`,
              )
            : []),
          "A narrower set of roles (the user names them): --council-members <integration>:<role>+<role>,... such as codex:review+opine",
        ],
      },
    ],
    tell: [
      "a member runs on its own subscription, so use is billed or limited there, not here",
      "only the user's own config decides the council: no repository can turn it on, and the answers are saved as council.enable and council.members in the user's config",
    ],
  }
}

/**
 * The council question and the members it skips. The question is raised only while no answer is
 * saved (`councilDecided`) and at least one integration could take part now: enabled, logged in
 * (each login is checked by running that integration's own status command, so this is where setup
 * status runs processes the SessionStart check never does) and not the integration this session's
 * root runs in. With none, nothing is asked. Once the council is on, a configured member that
 * cannot take part is reported with its reason, and skipped.
 */
const councilStatus = (env: Env, cwd: string) =>
  Effect.gen(function* () {
    const config = yield* councilConfig(env, cwd)
    if (config === undefined) return {}
    const root = sessionRoot(env) ?? "claude"
    if (yield* councilDecided(env)) {
      // Answered: nothing is asked, and no process runs unless the council is on with members.
      if (!config.council.enable) return {}
      const skipped = (yield* memberStatuses({ config, env, root })).flatMap((status) =>
        status.eligible ? [] : [{ member: status.member, reason: status.reason }],
      )
      return skipped.length === 0 ? {} : { skipped }
    }
    const found = yield* candidates({ config, env, root })
    const eligible = found.flatMap((one) => (one.eligible ? [one.integration] : []))
    return eligible.length === 0
      ? {}
      : {
          question: councilItem(
            eligible,
            found.flatMap((one) =>
              one.eligible ? [] : [{ integration: one.integration, reason: one.reason }],
            ),
          ),
        }
  }).pipe(Effect.provide(shellLive(env)))

/**
 * What `setup status` reports: the open items of the one detector (see `setupGaps`), and for each
 * open question what is known, the questions with the flag that applies each answer, and the facts
 * the person must hear before answering. For telemetry it first looks up the account's private
 * telemetry repository through `gh` (see `discoverTelemetryRepository`), so the questions reuse
 * what another machine recorded; the hook never does this. Read-only: nothing is installed or
 * written, and `gh` only reads.
 */
export const setupStatus = (env: Env, cwd: string) =>
  Effect.gen(function* () {
    const { lacks, questions } = yield* setupGaps(env, cwd)
    const effort = yield* effortOverride(env, cwd)
    const cloud = inCloudSession(env)
    const telemetry = questions.includes(TELEMETRY_QUESTION)
      ? telemetryItem(yield* discoverTelemetryRepository(env), cloud)
      : undefined
    const channel = questions.includes(CHANNEL_QUESTION) ? channelItem() : undefined
    const history = questions.includes(HISTORY_QUESTION) ? historyItem() : undefined
    const { question: council, skipped: councilSkipped } = yield* councilStatus(env, cwd)
    const asked = council === undefined ? questions : [...questions, COUNCIL_QUESTION]
    const repair =
      lacks.length === 0
        ? undefined
        : `missing ${lacks.join(", ")}: run \`setup --keep-effort\` with no questions, before the user's task`
    const apply = [
      "once the user's request is done, ask each open question with the question tool, one at a time, recommended answer first, and only what is open here; with no question tool, leave them for another session and say nothing about them",
      "then run `setup --keep-effort` once with every answer's flags; an answer left out changes nothing",
      ...(cloud
        ? [
            `save the same flags on the claude.ai environment's setup script line: ${cloudSetupLine("claude", undefined, "<flags>")}`,
          ]
        : []),
    ]
    return {
      screen: describeScreen(agentScreen(env, cwd)),
      open: [...lacks, ...asked, ...(effort === undefined ? [] : ["effort override"])],
      ...(effort === undefined ? {} : { effort }),
      ...(repair === undefined ? {} : { repair }),
      ...(telemetry === undefined ? {} : { telemetry }),
      ...(channel === undefined ? {} : { channel }),
      ...(history === undefined ? {} : { history }),
      ...(council === undefined ? {} : { council }),
      ...(councilSkipped === undefined ? {} : { councilSkipped }),
      ...(asked.length === 0 ? {} : { apply }),
    }
  })
