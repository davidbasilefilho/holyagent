import { Effect, Schema } from "effect"

import { PiProvider } from "../config/schema.ts"
import { doctor as runDoctor } from "../setup/doctor.ts"
import { FORM_CHOICES } from "../setup/form.ts"
import { turnOffIntegration } from "../setup/integration-off.ts"
import { COMPACTION_ANSWERS, GIT_ANSWERS } from "../setup/record.ts"
import { SCOPES } from "../setup/scope.ts"
import { CACHE_TTLS } from "../setup/settings.ts"
import { setup as runSetup, SETUP_TARGETS } from "../setup/steps.ts"
import { type Context, decode, requireCapability } from "./context.ts"
import { Usage } from "./usage.ts"

const Form = Schema.Struct({
  form: Schema.Literals(FORM_CHOICES),
  source: Schema.Literals(["flag", "detected", "default"]),
  reason: Schema.String,
})
const Choices = Schema.Struct({
  subagents: Schema.optionalKey(Schema.Boolean),
  contextCompression: Schema.optionalKey(Schema.Boolean),
  todo: Schema.optionalKey(Schema.Boolean),
  ask: Schema.optionalKey(Schema.Boolean),
  processes: Schema.optionalKey(Schema.Boolean),
  mcp: Schema.optionalKey(Schema.Boolean),
  computerUse: Schema.optionalKey(Schema.Boolean),
  browserUse: Schema.optionalKey(Schema.Boolean),
  minimaxMcp: Schema.optionalKey(Schema.Boolean),
  zaiMcp: Schema.optionalKey(Schema.Boolean),
  lunaReserve: Schema.optionalKey(Schema.Boolean),
  contextManagement: Schema.optionalKey(Schema.Boolean),
  autoReview: Schema.optionalKey(Schema.Boolean),
  justBash: Schema.optionalKey(Schema.Boolean),
  fff: Schema.optionalKey(Schema.Boolean),
})

const ClaudeChoices = Schema.Struct({
  gitInstructions: Schema.optionalKey(Schema.Literals(GIT_ANSWERS)),
  compaction: Schema.optionalKey(Schema.Literals(COMPACTION_ANSWERS)),
  historyDays: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
})

/** Strict operation inputs; host environment and process access remain trusted services. */
export const schemas = {
  setup: Schema.Struct({
    subagentCacheTtl: Schema.Literals(CACHE_TTLS),
    claude: Schema.optionalKey(ClaudeChoices),
    cloud: Schema.optionalKey(Schema.Boolean),
    keepEffort: Schema.optionalKey(Schema.Boolean),
    t3Workflow: Schema.optionalKey(Schema.Boolean),
    target: Schema.optionalKey(Schema.Literals(SETUP_TARGETS)),
    installedPackageRoot: Schema.optionalKey(Schema.String),
    replacePiRegistration: Schema.optionalKey(Schema.Boolean),
    expectedT3PiProfile: Schema.optionalKey(Schema.String),
    piProviders: Schema.optionalKey(Schema.Struct({ providers: Schema.Array(PiProvider) })),
    dryRun: Schema.Boolean,
    skipCtx7: Schema.Boolean,
    verifyAnonymousCtx7: Schema.optionalKey(Schema.Boolean),
    scope: Schema.optionalKey(Schema.Literals(SCOPES)),
    undo: Schema.optionalKey(Schema.Boolean),
    worktrees: Schema.optionalKey(Schema.Boolean),
    deviceAccess: Schema.optionalKey(Schema.Boolean),
    devicePreparation: Schema.optionalKey(Schema.Literals(["preview", "inspect", "apply"])),
    androidSdkArchive: Schema.optionalKey(Schema.String),
    desktopBrowseHandoff: Schema.optionalKey(Schema.Boolean),
    capabilities: Schema.optionalKey(Choices),
    form: Schema.optionalKey(Form),
  }),
  doctor: Schema.Struct({
    fix: Schema.Boolean,
    t3Workflow: Schema.optionalKey(Schema.Boolean),
    scope: Schema.optionalKey(Schema.Literals(SCOPES)),
    form: Schema.optionalKey(Form),
  }),
  turnOff: Schema.Struct({
    integration: Schema.Literals(["claude", "pi"]),
    dryRun: Schema.Boolean,
  }),
}

/** Runs setup against the host-supplied process service and working directory. */
export const setup = (context: Context, input: typeof schemas.setup.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.setup, input)
    yield* requireCapability(context, "setup")
    if (
      request.undo === true &&
      (Object.keys(request.capabilities ?? {}).length > 0 || request.form?.source === "flag")
    )
      return yield* new Usage({
        message: "--undo takes no capability flag and no --form",
        hint: "Choose undo without capability or form overrides.",
      })
    return yield* runSetup(context.env, { ...request, cwd: context.cwd })
  })

/**
 * Takes back what the Claude Code or Pi setup wrote and recorded, for the integration's off switch
 * (see `turnOffIntegration`); it removes only a recorded value that still equals what setup wrote.
 */
export const turnOff = (context: Context, input: typeof schemas.turnOff.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.turnOff, input)
    yield* requireCapability(context, "setup")
    return yield* turnOffIntegration(context.env, request.integration, {
      dryRun: request.dryRun,
      cwd: context.cwd,
    })
  })

/** Runs diagnostics, optionally applying fixes only when the host authorizes them. */
export const doctor = (context: Context, input: typeof schemas.doctor.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.doctor, input)
    yield* requireCapability(context, request.fix ? "doctor.fix" : "doctor.read")
    return yield* runDoctor(context.env, { ...request, cwd: context.cwd })
  })
