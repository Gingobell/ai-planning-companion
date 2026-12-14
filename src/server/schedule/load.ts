import type { TimeInterval } from "@/domain/records";
import type { ScheduleItem } from "@/domain/schedule/day-items";
import type { ScopedRepositories } from "@/data/scoped-repositories";

// Loads the task blocks and fixed commitments that overlap a range, as the items the today and week views show.
// Reads only through the signed-in user's scoped repositories.
export async function loadSchedule(repos: ScopedRepositories, range: TimeInterval): Promise<ScheduleItem[]> {
  const [blocks, commitments, tasks] = await Promise.all([
    repos.timeBlocks.listOverlapping(range),
    repos.fixedCommitments.listOverlapping(range),
    repos.tasks.list(),
  ]);
  const titles = new Map(tasks.map((task) => [task.id, task.title]));
  // A canceled task is no longer planned work, so its blocks are left out, as elsewhere in planning.
  const canceled = new Set(tasks.filter((task) => task.status === "canceled").map((task) => task.id));
  return [
    ...blocks
      .filter((block) => !canceled.has(block.taskId))
      .map((block): ScheduleItem => ({
        id: block.id,
        kind: block.status === "proposed" ? "proposed" : "task",
        title: titles.get(block.taskId) ?? "Task",
        version: block.version,
        start: block.start,
        end: block.end,
      })),
    ...commitments.map((commitment): ScheduleItem => ({
      id: commitment.id,
      kind: "fixed",
      title: commitment.title ?? "Busy",
      version: commitment.version,
      start: commitment.start,
      end: commitment.end,
    })),
  ];
}
