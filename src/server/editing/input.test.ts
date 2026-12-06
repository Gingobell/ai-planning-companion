import { describe, expect, it } from "vitest";
import { parseBlockMove, parseBlockRemove, parseTaskEdit } from "@/server/editing/input";

const INVALID = { kind: "invalid", error: "Something went wrong. Please reload the page and try again." };

describe("parseBlockMove: moving a block from a page", () => {
  const move = { blockId: "task-1:block", version: 2, start: "2026-12-05T17:00:00Z", end: "2026-12-05T19:00:00Z" };

  it("accepts an id, the version the user saw, and a start and end", () => {
    expect(parseBlockMove(move)).toEqual({
      kind: "ok",
      value: { blockId: "task-1:block", version: 2, change: { kind: "move", start: move.start, end: move.end } },
    });
  });

  it("refuses ids, versions and times of the wrong kind", () => {
    expect(parseBlockMove({ ...move, blockId: {} })).toEqual(INVALID);
    expect(parseBlockMove({ ...move, blockId: "x".repeat(201) })).toEqual(INVALID);
    expect(parseBlockMove({ ...move, version: "2" })).toEqual(INVALID);
    expect(parseBlockMove({ ...move, version: 0 })).toEqual(INVALID);
    expect(parseBlockMove({ ...move, version: 1.5 })).toEqual(INVALID);
    expect(parseBlockMove({ ...move, start: "tomorrow" })).toEqual(INVALID);
    expect(parseBlockMove(null)).toEqual(INVALID);
  });
});

describe("parseBlockRemove", () => {
  it("accepts an id and version and refuses anything else", () => {
    expect(parseBlockRemove({ blockId: "task-1:block", version: 2 })).toEqual({
      kind: "ok",
      value: { blockId: "task-1:block", version: 2, change: { kind: "remove" } },
    });
    expect(parseBlockRemove({ blockId: 7, version: 2 })).toEqual(INVALID);
  });
});

describe("parseTaskEdit: changing a task's details from a page", () => {
  const edit = { taskId: "task-1", version: 3 };

  it("accepts the editable fields, with null to clear an optional one", () => {
    const change = {
      title: "Lab 5 report",
      category: "School",
      deadline: "2026-12-08T07:59:00Z",
      priority: "high",
      estimatedMinutes: 90,
      goalId: null,
    };
    expect(parseTaskEdit({ ...edit, change })).toEqual({ kind: "ok", value: { ...edit, change } });
    expect(parseTaskEdit({ ...edit, change: { deadline: null, estimatedMinutes: null } })).toMatchObject({
      kind: "ok",
    });
  });

  it("leaves the meaning of a bad estimate to the rules, which explain it", () => {
    expect(parseTaskEdit({ ...edit, change: { estimatedMinutes: 0 } })).toMatchObject({ kind: "ok" });
  });

  it("refuses fields it does not know, such as the status or the owner", () => {
    expect(parseTaskEdit({ ...edit, change: { status: "completed" } })).toEqual(INVALID);
    expect(parseTaskEdit({ ...edit, change: { userId: "someone-else" } })).toEqual(INVALID);
  });

  it("refuses values of the wrong kind or length", () => {
    expect(parseTaskEdit({ ...edit, change: { title: 5 } })).toEqual(INVALID);
    expect(parseTaskEdit({ ...edit, change: { title: "x".repeat(201) } })).toEqual(INVALID);
    expect(parseTaskEdit({ ...edit, change: { priority: "urgent" } })).toEqual(INVALID);
    expect(parseTaskEdit({ ...edit, change: { deadline: "next week" } })).toEqual(INVALID);
    expect(parseTaskEdit({ ...edit, change: { estimatedMinutes: Number.POSITIVE_INFINITY } })).toEqual(INVALID);
    expect(parseTaskEdit({ taskId: "task-1", version: 3 })).toEqual(INVALID);
  });
});
