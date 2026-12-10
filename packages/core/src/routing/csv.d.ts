/** CSV imported with `with { type: "text" }` is its text. */
declare module "*.csv" {
  const text: string
  export default text
}
