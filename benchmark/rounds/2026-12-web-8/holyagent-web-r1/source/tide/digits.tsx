import styles from "./digits.module.css"

/**
 * A time in cells of one width, for a typeface whose figures differ in width: the readout would
 * shake as it counts. A screen reader gets the time in one piece.
 */
export function Digits({ value }: { readonly value: string }) {
  return (
    <>
      <span className="unseen">{value}</span>
      <span className={styles.digits} aria-hidden="true">
        {Array.from(value, (character, index) => (
          <span
            // The cells never move, so their place is what they are.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            data-colon={character === ":" ? "" : undefined}
          >
            {character}
          </span>
        ))}
      </span>
    </>
  )
}
