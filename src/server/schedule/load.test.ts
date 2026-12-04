import { describe, expect, it } from "vitest";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser } from "@/data/scoped-repositories";
import { loadSchedule } from "@/server/schedule/load";

const range = { start: "2026-12-02T08:00:00Z", end: "2026-12-03T08:00:00Z" };

describe("loadSchedule (T1, T2, T8)", () => {
  it("turns blocks and commitments into items, and shows none of another account's", async () => {
    const store = createMemoryStore();
    const repos = scopeToUser(store.repos, "user-1");
    const other = scopeToUser(store.repos, "user-2");
    await repos.tasks.save({
      id: "task-1",
      version: 0,
      title: "Write the lab report",
      category: "Coursework",
      priority: "medium",
      status: "not-started",
      remindersEnabled: false,
      acceptance: "accepted",
    });
    const times = { start: "2026-12-02T17:00:00Z", end: "2026-12-02T18:00:00Z" };
    await repos.timeBlocks.save({ id: "b1", version: 0, taskId: "task-1", status: "accepted", ...times });
    await repos.timeBlocks.save({ id: "b2", version: 0, taskId: "task-1", status: "proposed", ...times });
    await repos.fixedCommitments.save({ id: "c1", version: 0, ...times });
    await other.fixedCommitments.save({ id: "c2", version: 0, title: "Someone else's class", ...times });

    const items = await loadSchedule(repos, range);
    expect(items.map((entry) => [entry.id, entry.kind, entry.title])).toEqual([
      ["b1", "task", "Write the lab report"],
      ["b2", "proposed", "Write the lab report"],
      ["c1", "fixed", "Busy"],
    ]);
  });
});
