const waiting = new Set<() => void>()
let frame = 0

const flush = () => {
  frame = 0
  const jobs = [...waiting]
  waiting.clear()
  for (const job of jobs) job()
}

/**
 * Runs `job` once, on the next frame, together with every other job already
 * waiting. Nothing is scheduled while the set is empty, so an idle UI stops.
 */
export const onFrame = (job: () => void) => {
  waiting.add(job)
  if (frame === 0) frame = requestAnimationFrame(flush)
}
