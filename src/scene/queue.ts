import { rig } from './rig.ts'

/**
 * Slow work, done a little per frame: painting textures, raising plants.
 * Until the `essential` jobs are finished, nothing is shown.
 */
type Work = Generator<unknown, unknown>
interface Job { work: Work; essential: boolean; begun: boolean }
/** Yielded by a job that can do nothing until something else happens, so the next one gets the time. */
export const WAIT = Symbol('wait')
let jobs: Job[] = []

/** Adds jobs in order, at the back or the front. Returns a function that drops any still waiting. */
export function enqueue(work: Work[], { essential = false, first = false } = {}) {
  const added = work.map((w) => ({ work: w, essential, begun: false }))
  jobs = first ? [...added, ...jobs] : essential ? [...jobs.filter((j) => j.essential), ...added, ...jobs.filter((j) => !j.essential)] : [...jobs, ...added]
  return () => { jobs = jobs.filter((j) => !added.includes(j)) }
}

/** Works for about `ms`. Returns true while there is more to do. */
export function runQueue(ms: number) {
  const until = performance.now() + ms
  const step = (job: Job) => {
    job.begun = true
    const { done, value } = job.work.next()
    if (done) jobs = jobs.filter((j) => j !== job)
    return !done && value === WAIT
  }
  // Start everything the first picture needs, so what other threads can do is under way.
  for (const job of jobs) if (job.essential && !job.begun) step(job)
  const waits = new Set<Job>()
  while (performance.now() < until) {
    const essential = jobs.some((j) => j.essential)
    const job = jobs.find((j) => !waits.has(j) && (j.essential || !essential))
    if (!job) break
    if (step(job)) waits.add(job)
  }
  rig.loading = jobs.some((j) => j.essential)
  return jobs.length > 0
}
