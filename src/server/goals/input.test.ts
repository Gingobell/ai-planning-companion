import { describe, expect, it } from "vitest";
import { parseShown, parseShownReport, parseStepReport, parseTaskStatus } from "@/server/goals/input";

describe("goals page input", () => {
  it("accepts the three report kinds and nothing else", () => {
    expect(parseStepReport("partial")).toEqual({ kind: "ok", value: "partial" });
    expect(parseStepReport("correction")).toMatchObject({ kind: "invalid" });
    expect(parseStepReport(42)).toMatchObject({ kind: "invalid" });
  });

  it("accepts the five task states and nothing else", () => {
    expect(parseTaskStatus("canceled")).toEqual({ kind: "ok", value: "canceled" });
    expect(parseTaskStatus("done")).toMatchObject({ kind: "invalid" });
  });

  it("accepts a record id with the version the page showed", () => {
    expect(parseShown({ id: "s1", version: 3 })).toEqual({ kind: "ok", value: { id: "s1", version: 3 } });
    expect(parseShown({ id: "s1" })).toMatchObject({ kind: "invalid" });
    expect(parseShown({ id: "s1", version: -1 })).toMatchObject({ kind: "invalid" });
    expect(parseShown({ id: "s1", version: 1.5 })).toMatchObject({ kind: "invalid" });
    expect(parseShown({ id: "", version: 0 })).toMatchObject({ kind: "invalid" });
    expect(parseShown("s1")).toMatchObject({ kind: "invalid" });
  });

  it("accepts a report id from the page and refuses a missing or too long one", () => {
    expect(parseShownReport({ id: "s1", version: 0, reportId: "r1" })).toEqual({
      kind: "ok",
      value: { id: "s1", version: 0, reportId: "r1" },
    });
    expect(parseShownReport({ id: "s1", version: 0 })).toMatchObject({ kind: "invalid" });
    expect(parseShownReport({ id: "s1", version: 0, reportId: "x".repeat(201) })).toMatchObject({ kind: "invalid" });
  });
});
