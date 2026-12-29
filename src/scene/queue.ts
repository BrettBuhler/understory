import { rig } from './rig.ts'

/**
 * Slow work, done a little per frame: painting textures, raising plants.
 * Until the `essential` jobs are finished, nothing is shown.
 */
type Work = Generator<void, unknown>
interface Job { work: Work; essential: boolean }
let jobs: Job[] = []

/** Adds jobs in order, at the back or the front. Returns a function that drops any still waiting. */
export function enqueue(work: Work[], { essential = false, first = false } = {}) {
  const added = work.map((w) => ({ work: w, essential }))
  jobs = first ? [...added, ...jobs] : essential ? [...jobs.filter((j) => j.essential), ...added, ...jobs.filter((j) => !j.essential)] : [...jobs, ...added]
  return () => { jobs = jobs.filter((j) => !added.includes(j)) }
}

/** Works for about `ms`. Returns true while there is more to do. */
export function runQueue(ms: number) {
  const until = performance.now() + ms
  while (jobs.length && performance.now() < until) {
    const job = jobs[0]
    if (job.work.next().done) jobs = jobs.filter((j) => j !== job)
  }
  rig.loading = jobs.some((j) => j.essential)
  return jobs.length > 0
}
