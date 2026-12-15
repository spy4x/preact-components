/**
 * Pick the `data-*` keys out of an object, such as a component's props, so a component can spread
 * a caller's analytics or test hooks onto its root without spreading every other prop with them.
 *
 * @param source Any object; only its own enumerable `data-*` keys are kept.
 * @returns A new object holding those keys and their values.
 */
export function dataAttributes(source: object): Record<`data-${string}`, string | undefined> {
  return Object.fromEntries(Object.entries(source).filter(([key]) => key.startsWith("data-")))
}
