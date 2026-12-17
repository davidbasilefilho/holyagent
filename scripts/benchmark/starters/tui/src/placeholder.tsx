/** The screen of a vision that has not been designed yet. */
export function Placeholder(props: { readonly number: number }) {
  return (
    <box border padding={1} flexDirection="column" gap={1}>
      <text>
        <strong>Tide · Vision {props.number}</strong>
      </text>
      <text>This vision has not been designed yet.</text>
    </box>
  )
}
