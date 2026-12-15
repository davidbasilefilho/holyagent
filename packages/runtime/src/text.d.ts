/** Text files imported with `with { type: "text" }` are their text. */
declare module "*.txt" {
  const text: string
  export default text
}
