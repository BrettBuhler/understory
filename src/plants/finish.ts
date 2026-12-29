/** Run a generator to its end in one go. */
export function finish<T>(g: Generator<unknown, T>): T {
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}
