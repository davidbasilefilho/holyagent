import { Schema } from "effect"

/** What a hook reads from the host's payload; the other fields are of no use here. */
export const Payload = Schema.Struct({
  tool_name: Schema.optionalKey(Schema.String),
  tool_input: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  agent_type: Schema.optionalKey(Schema.String),
  agent_id: Schema.optionalKey(Schema.String),
  cwd: Schema.optionalKey(Schema.String),
  session_id: Schema.optionalKey(Schema.String),
  hook_event_name: Schema.optionalKey(Schema.String),
  source: Schema.optionalKey(Schema.String),
  tool_response: Schema.optionalKey(Schema.Unknown),
  // The Stop fields that tell whether anything still runs. They are read as they come, so a host
  // that changes their shape leaves the stop hook silent instead of failing every other hook.
  stop_hook_active: Schema.optionalKey(Schema.Unknown),
  background_tasks: Schema.optionalKey(Schema.Unknown),
  session_crons: Schema.optionalKey(Schema.Unknown),
  // The model fields of SessionStart (`model`, absent after some starts) and PostModelSwitch
  // (`to_model`). Read as they come, like the Stop fields: a host that sends another shape leaves
  // the model guard without a record, not every other hook without a payload.
  model: Schema.optionalKey(Schema.Unknown),
  to_model: Schema.optionalKey(Schema.Unknown),
})
