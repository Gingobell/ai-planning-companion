import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LanguageModel } from "@/llm/language-model";
import type { CurrentUser } from "@/server/current-user";
import { ALICE, createIntegrationDb } from "@/server/testing/integration-db";

// Integration test for the reminder action's chat side (#23 R7): the real action and delivery over a PGlite
// database. The session, Next.js's page refresh and Gemini are stand-ins; a missing model stands for a missing
// GEMINI_API_KEY, so the template words the check-in.
const stubs = vi.hoisted(() => ({
  current: undefined as CurrentUser | undefined,
  model: undefined as LanguageModel | undefined,
  refreshed: 0,
}));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => stubs.current }));
vi.mock("next/cache", () => ({
  refresh: () => {
    stubs.refreshed += 1;
  },
}));
vi.mock("@/llm/gemini", () => ({
  getLanguageModel: () => {
    if (stubs.model === undefined) throw new Error("GEMINI_API_KEY is not set");
    return stubs.model;
  },
}));

const { deliverDueRemindersAction } = await import("@/server/reminders/actions");

// 08:00 and 09:01 on Tuesday, December 8, 2026 in Los Angeles; the action reads the clock. Reminders are planned
// only from the current time on, so the first call at 08:00 plans the 09:00 check-in, as an open app does.
const EIGHT = "2026-12-08T16:00:00Z";
const NOW = "2026-12-08T17:01:00Z";

const db = await createIntegrationDb();
const alice = db.as(ALICE);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

beforeEach(async () => {
  await db.reset();
  stubs.current = alice;
  stubs.model = undefined;
  stubs.refreshed = 0;
});

afterEach(() => {
  stubs.current = undefined;
});

afterAll(async () => {
  vi.useRealTimers();
  await db.close();
});

describe("deliverDueRemindersAction posts the check-in to today's chat (#23 R7)", () => {
  it("adds one check-in message when the check-in is delivered, and none on the next call", async () => {
    vi.setSystemTime(new Date(EIGHT));
    expect(await deliverDueRemindersAction()).toMatchObject({ status: "delivered", delivered: [] });
    expect(stubs.refreshed).toBe(0);

    vi.setSystemTime(new Date(NOW));
    const result = await deliverDueRemindersAction();
    expect(result.status).toBe("delivered");
    const checkIn =
      result.status === "delivered" ? result.delivered.find((entry) => entry.kind === "check-in") : undefined;
    expect(checkIn).toBeDefined();

    const chat = await alice.repos.messages.listByChatDate("2026-12-08");
    expect(chat).toEqual([
      expect.objectContaining({ id: `${checkIn?.id}:message`, role: "assistant", createdAt: NOW }),
    ]);
    expect(chat[0]?.text).toContain("Nothing is planned for today");
    expect(stubs.refreshed).toBe(1);

    await deliverDueRemindersAction();
    expect(await alice.repos.messages.listByChatDate("2026-12-08")).toHaveLength(1);
    expect(stubs.refreshed).toBe(1);
  });
});
