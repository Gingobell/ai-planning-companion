import { describe, expect, it } from "vitest";
import { parseStepReport, parseStepTitle, parseTaskStatus } from "@/server/goals/input";

const form = (title: unknown) => {
  const data = new FormData();
  if (typeof title === "string") data.set("title", title);
  return data;
};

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

  it("trims a step title and refuses an empty or too long one", () => {
    expect(parseStepTitle(form("  Outline  "))).toEqual({ kind: "ok", value: "Outline" });
    expect(parseStepTitle(form("   "))).toEqual({ kind: "invalid", error: "Give the step a name." });
    expect(parseStepTitle(form(undefined))).toMatchObject({ kind: "invalid" });
    expect(parseStepTitle(form("x".repeat(201)))).toMatchObject({ kind: "invalid" });
  });
});
