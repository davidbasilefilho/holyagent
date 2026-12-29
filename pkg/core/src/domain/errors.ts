import { Data } from "effect"

import { type Fact, FACT_ADVICE, FACT_WORDS } from "./personal-fact.ts"
import { SHIP_RULE } from "./ship.ts"

/** A referenced Intent or Assignment does not exist. */
export class UnknownRecord extends Data.TaggedError("UnknownRecord")<{
  readonly kind: "intent" | "assignment"
  readonly id: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Unknown ${this.kind} ${this.id}`
  }
}

/** A record with this id already exists, so a create would overwrite it. */
export class DuplicateRecord extends Data.TaggedError("DuplicateRecord")<{
  readonly kind: "intent" | "assignment"
  readonly id: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `A ${this.kind} with id ${this.id} already exists`
  }
}

/** An ownership path is absolute, climbs out of the project or is not portable. */
export class InvalidPath extends Data.TaggedError("InvalidPath")<{
  readonly path: string
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Invalid path "${this.path}": ${this.reason}`
  }
}

/** An input does not match its schema, or breaks a rule that the schema cannot express. */
export class InvalidDraft extends Data.TaggedError("InvalidDraft")<{
  readonly message: string
}> {}

/** An Assignment of a writing route owns no path, so nothing bounds what it may change. */
export class MissingOwnership extends Data.TaggedError("MissingOwnership")<{
  readonly roleTask: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.roleTask} writes, so it needs an ownership path or operational resource`
  }
}

/** A text of a record that is published with the project says who or where a person is. */
export class PersonalFact extends Data.TaggedError("PersonalFact")<{
  readonly field: string
  readonly fact: Fact
}> {
  /** The description shown to the user, which never repeats the text. */
  override get message() {
    return `${this.field} names ${FACT_WORDS[this.fact]}, and the record is published with the project: ${FACT_ADVICE[this.fact]}`
  }
}

/** The Intent changed materially since the revision the Assignment was written against. */
export class StaleRevision extends Data.TaggedError("StaleRevision")<{
  readonly given: number
  readonly live: number
}> {
  /** The description shown to the user. */
  override get message() {
    return `Stale intent revision ${this.given}; the live revision is ${this.live}`
  }
}

/** The Intent is closed, so it authorizes no new work. */
export class IntentClosed extends Data.TaggedError("IntentClosed")<{
  readonly intentId: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Intent ${this.intentId} is closed; reopen it first`
  }
}

/** The Intent cannot close while Assignments of it are Running or wait for acceptance. */
export class IntentHasOpenWork extends Data.TaggedError("IntentHasOpenWork")<{
  readonly intentId: string
  readonly running: ReadonlyArray<string>
  readonly unaccepted: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `Intent ${this.intentId} has Running (${this.running.join(", ")}) or unaccepted (${this.unaccepted.join(", ")}) Assignments; settle them or give a reason to drop them`
  }
}

/** The operation does not apply to the record's current state. */
export class InvalidTransition extends Data.TaggedError("InvalidTransition")<{
  readonly id: string
  readonly state: string
  readonly action: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Cannot ${this.action} ${this.id} while it is ${this.state}`
  }
}

/** An Assignment that must be judged independently was about to be done by the root itself. */
export class DirectStartRefused extends Data.TaggedError("DirectStartRefused")<{
  readonly id: string
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.id} cannot be started as direct work: ${this.reason}`
  }
}

/** A Running writer already owns paths that overlap the ones this writer would own. */
export class OwnershipConflict extends Data.TaggedError("OwnershipConflict")<{
  readonly id: string
  readonly runningId: string
  readonly path: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.id} cannot start: ${this.runningId} is Running and owns an overlapping path (${this.path})`
  }
}

/**
 * The writers already Running on this machine fill its budget (see `writerBudget`), so the
 * Assignment stays Ready until one closes or the limit eases. The message names what to wait for.
 */
export class OverBudget extends Data.TaggedError("OverBudget")<{
  readonly id: string
  readonly running: number
  readonly writers: number
  readonly limit: "cores" | "memory" | "load" | "pinned"
  readonly detail: string
  readonly waitFor: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.id} stays Ready: ${this.running} writers are already Running on this machine and its budget is ${this.writers}, limited by ${this.limit} (${this.detail}). Wait for ${this.waitFor}, then dispatch it again by id`
  }
}

/** A dependency is not Succeeded and accepted at the Assignment's Intent revision. */
export class DependencyNotAccepted extends Data.TaggedError("DependencyNotAccepted")<{
  readonly id: string
  readonly dependency: string
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.id} cannot start: dependency ${this.dependency} ${this.reason}`
  }
}

/** An acceptance does not support every blocking criterion and required evidence label. */
export class InsufficientAcceptance extends Data.TaggedError("InsufficientAcceptance")<{
  readonly id: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Acceptance of ${this.id} rejected: ${this.detail}`
  }
}

/** The specialist that is being bound disagrees with the Assignment or its own registry entry. */
export class SpecialistMismatch extends Data.TaggedError("SpecialistMismatch")<{
  readonly agentId: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Specialist ${this.agentId}: ${this.detail}`
  }
}

/** A Running Assignment cannot succeed before a specialist is recorded for it. */
export class SpecialistNotRecorded extends Data.TaggedError("SpecialistNotRecorded")<{
  readonly id: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.id} has no recorded specialist, so it cannot be closed as Succeeded`
  }
}

/** A goal criterion the user wrote cannot be edited or removed without a material update. */
export class CriterionLocked extends Data.TaggedError("CriterionLocked")<{
  readonly id: string
  readonly action: "edit" | "remove"
}> {
  /** The description shown to the user. */
  override get message() {
    return `Criterion ${this.id} is the user's; ${this.action} it only with a material update (--material)`
  }
}

/** A change to the goal criteria was not marked material, so the revision would not move. */
export class CriteriaChangeNotMaterial extends Data.TaggedError("CriteriaChangeNotMaterial")<
  Record<never, never>
> {
  /** The description shown to the user. */
  override get message() {
    return "Changing the goal criteria is a material change: it moves the revision, and a criterion whose text or kind changes clears the baseline, so pass --material"
  }
}

/** An addition to the goal criteria does not say why it is there. */
export class AdditionWithoutWhy extends Data.TaggedError("AdditionWithoutWhy")<{
  readonly text: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `The addition "${this.text}" needs a why: checkable or guardrail`
  }
}

/** A goal criterion id the Intent does not hold, or the Intent has no goal. */
export class UnknownCriterion extends Data.TaggedError("UnknownCriterion")<{
  readonly intentId: string
  readonly ids: ReadonlyArray<string>
  readonly known: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `Intent ${this.intentId} has no goal criterion ${this.ids.join(", ")}; ${
      this.known.length === 0 ? "it has none" : `it has ${this.known.join(", ")}`
    }`
  }
}

/** The baseline of the Intent's goal was already recorded at its live revision. */
export class BaselineAlreadyRecorded extends Data.TaggedError("BaselineAlreadyRecorded")<{
  readonly intentId: string
  readonly revision: number
}> {
  /** The description shown to the user. */
  override get message() {
    return `Intent ${this.intentId} already has its baseline at revision ${this.revision}; a new revision allows another`
  }
}

/** A baseline needs goal criteria to measure, and the Intent has none. */
export class NoGoalCriteria extends Data.TaggedError("NoGoalCriteria")<{
  readonly intentId: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Intent ${this.intentId} has no goal criteria to record a baseline against`
  }
}

/** The project requires a ship timing on its Intents (`intents.requireShip`), and none was given. */
export class ShipRequired extends Data.TaggedError("ShipRequired")<{
  readonly action: "create" | "clear"
}> {
  /** The description shown to the user. */
  override get message() {
    return `This project requires a ship timing on every Intent (intents.requireShip): ${this.action === "create" ? "give one when creating it" : "it cannot be cleared"}. ship is ${SHIP_RULE}`
  }
}

const VERSION_REFUSED =
  "With `intents.smallVersions` on, work gets no version number here because it is published as soon as it is ready. Leave out the version number; `--ship` still accepts `future` and `whenever`."

/** The person keeps versions small (`intents.smallVersions`), and the ship timing names a release. */
export class VersionRefused extends Data.TaggedError("VersionRefused")<Record<never, never>> {
  /** The description shown to the user. */
  override get message() {
    return VERSION_REFUSED
  }
}

const FINISHED_PART =
  "This Intent already has a finished part, and `intents.smallVersions` publishes completed work right away. Put the new wish in an Intent of its own and publish what is finished now. Even if the person asked for it here, tell them plainly what waiting would cost before delaying what is ready. When they have heard that and still want it in this version, `--person-insists` lets it through."

/** The person keeps versions small, and an Intent with a finished part was given a new requirement. */
export class FinishedPartWaits extends Data.TaggedError("FinishedPartWaits")<Record<never, never>> {
  /** The description shown to the user. */
  override get message() {
    return FINISHED_PART
  }
}
