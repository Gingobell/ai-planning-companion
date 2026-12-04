import { describe, expect, it } from "vitest";
import { parseLocalTime, parseRecordId, parseTaskSwitch, parseWording } from "@/server/preferences/input";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("server action input", () => {
  it("accepts a record id and rejects anything that is not a short string", () => {
    expect(parseRecordId("pref-1")).toEqual({ kind: "ok", value: "pref-1" });
    expect(parseRecordId("").kind).toBe("invalid");
    expect(parseRecordId("x".repeat(201)).kind).toBe("invalid");
    expect(parseRecordId({ id: "pref-1" }).kind).toBe("invalid");
  });

  it("accepts only HH:MM times", () => {
    expect(parseLocalTime("21:00")).toEqual({ kind: "ok", value: "21:00" });
    expect(parseLocalTime("abc").kind).toBe("invalid");
  });

  it("accepts a task switch only with a string id and a real boolean", () => {
    expect(parseTaskSwitch("task-1", true)).toEqual({ kind: "ok", value: { taskId: "task-1", enabled: true } });
    expect(parseTaskSwitch("task-1", "yes").kind).toBe("invalid");
    expect(parseTaskSwitch(42, false).kind).toBe("invalid");
  });

  it("reads corrected wording with or without a time window", () => {
    expect(parseWording(form({ description: " Reading ", scope: "reading", start: "", end: "" }))).toEqual({
      kind: "ok",
      value: { description: "Reading", scope: "reading" },
    });
    expect(parseWording(form({ description: "Reading", scope: "reading", start: "20:00", end: "21:00" }))).toEqual({
      kind: "ok",
      value: { description: "Reading", scope: "reading", preferredWindow: { start: "20:00", end: "21:00" } },
    });
  });

  it.each<[Record<string, string>, string]>([
    [{ description: "", scope: "reading" }, "empty description"],
    [{ description: "Reading", scope: "reading", start: "abc", end: "21:00" }, "a time that is not HH:MM"],
    [{ description: "Reading", scope: "reading", start: "20:00", end: "" }, "only one time"],
    [{ description: "Reading", scope: "reading", start: "20:00", end: "20:00" }, "an empty window"],
    [{ description: "x".repeat(201), scope: "reading" }, "text over the limit"],
  ])("rejects wording with %j (%s)", (fields) => {
    expect(parseWording(form(fields)).kind).toBe("invalid");
  });
});
