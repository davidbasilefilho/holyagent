import styles from "./digits.module.css"

/**
 * A countdown in a face without figures of one width: each figure gets a cell of the width
 * `--digit` sets, so the number stands still while it counts.
 */
export function Digits({ value }: { readonly value: string }) {
  return (
    <>
      <span className={styles["spoken"]}>{value}</span>
      <span className={styles["digits"]} aria-hidden="true">
        {Array.from(value).map((character, index) => (
          // The places of a clock are its order, so the index is what identifies them.
          // oxlint-disable-next-line react/no-array-index-key
          <span key={index} data-colon={character === ":" || undefined}>
            {character}
          </span>
        ))}
      </span>
    </>
  )
}
