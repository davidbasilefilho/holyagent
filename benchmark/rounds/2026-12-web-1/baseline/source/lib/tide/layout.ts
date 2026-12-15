import type { Task } from "./types"

/** Where a scheduled task sits among the tasks it overlaps: lane `lane` of `lanes` side-by-side lanes. */
export interface LanePlacement {
  readonly lane: number
  readonly lanes: number
}

/**
 * Lays overlapping tasks out side by side. Tasks that overlap, directly or through a chain, form a cluster;
 * each takes the first free lane in its cluster, and every task of the cluster shares its lane count.
 */
export function layoutLanes(tasks: readonly Task[]): Map<string, LanePlacement> {
  const sorted = tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start || b.duration - a.duration)
  const result = new Map<string, LanePlacement>()
  let cluster: { id: string; lane: number }[] = []
  let laneEnds: number[] = []
  let clusterEnd = -Infinity

  const flush = () => {
    const lanes = Math.max(1, laneEnds.length)
    for (const entry of cluster) result.set(entry.id, { lane: entry.lane, lanes })
    cluster = []
    laneEnds = []
  }

  for (const task of sorted) {
    if (task.start >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= task.start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(task.start + task.duration)
    } else {
      laneEnds[lane] = task.start + task.duration
    }
    cluster.push({ id: task.id, lane })
    clusterEnd = Math.max(clusterEnd, task.start + task.duration)
  }
  flush()
  return result
}
