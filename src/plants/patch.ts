/**
 * Swap a piece of one of three's shaders for our own. If an update to three has moved or
 * renamed it, say so loudly: the page would still draw, only wrongly.
 */
export function patch(source: string, find: string | RegExp, put: string) {
  const out = source.replace(find, () => put)
  if (out === source) console.error('patch: not found in this version of three:', String(find).slice(0, 80))
  return out
}

/** Several in a row. */
export const patchAll = (source: string, swaps: [string | RegExp, string][]) =>
  swaps.reduce((s, [find, put]) => patch(s, find, put), source)
