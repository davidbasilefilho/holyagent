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
})
