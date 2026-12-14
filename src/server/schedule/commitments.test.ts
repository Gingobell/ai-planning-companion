import { beforeEach, describe, expect, it } from "vitest";
import type { FixedCommitment, User } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import type { ApplyContext } from "@/server/preferences/apply";
import { addCommitment, removeCommitment } from "@/server/schedule/commitments";

const USER = "user-1";
const OTHER = "user-2";
// 08:00 on Tuesday, December 8, 2026 in Los Angeles.
const NOW = "2026-12-08T16:00:00Z";

const settings: User = {
  id: USER,
  version: 0,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: [],
};

const seminar = { id: "c1", title: "Seminar", date: "2026-12-15", start: "14:00", end: "16:00" };

let repos: ScopedRepositories;
let otherRepos: ScopedRepositories;
let context: ApplyContext;

beforeEach(async () => {
  const store = createMemoryStore();
  repos = scopeToUser(store.repos, USER);
  otherRepos = scopeToUser(store.repos, OTHER);
  context = { repos, userId: USER, now: NOW };
  await repos.user.save(settings);
});

describe("addCommitment (#104, form on Today and Week)", () => {
  it("saves a fixed commitment in the user's time zone, with its title trimmed", async () => {
    expect(await addCommitment(context, { ...seminar, title: "  Seminar " })).toEqual({ status: "saved" });
    expect(await repos.fixedCommitments.get("c1")).toMatchObject({
      userId: USER,
      title: "Seminar",
      start: "2026-12-15T22:00:00Z",
      end: "2026-12-16T00:00:00Z",
    });
  });

  it("saves one without a title", async () => {
    expect(await addCommitment(context, { ...seminar, title: "  " })).toEqual({ status: "saved" });
    expect((await repos.fixedCommitments.get("c1"))?.title).toBeUndefined();
  });

  it("explains times that do not work and saves nothing", async () => {
    expect(await addCommitment(context, { ...seminar, end: "14:00" })).toEqual({
      status: "error",
      error: "The end must be after the start.",
    });
    expect(await repos.fixedCommitments.list()).toEqual([]);
  });

  it("saves a retried click once", async () => {
    await addCommitment(context, seminar);
    expect(await addCommitment(context, seminar)).toEqual({ status: "saved" });
    expect(await repos.fixedCommitments.list()).toHaveLength(1);
  });
});

describe("removeCommitment", () => {
  const saved: FixedCommitment = {
    id: "c1",
    userId: USER,
    version: 0,
    start: "2026-12-15T22:00:00Z",
    end: "2026-12-16T00:00:00Z",
  };

  it("removes a commitment the page showed at its current version", async () => {
    await repos.fixedCommitments.save(saved);
    expect(await removeCommitment(context, { id: "c1", version: 1 })).toEqual({ status: "saved" });
    expect(await repos.fixedCommitments.get("c1")).toBeUndefined();
  });

  it("refuses a page that showed an older version", async () => {
    await repos.fixedCommitments.save(saved);
    await repos.fixedCommitments.save({ ...saved, version: 1, title: "Changed elsewhere" });
    expect(await removeCommitment(context, { id: "c1", version: 1 })).toMatchObject({ status: "error" });
    expect(await repos.fixedCommitments.get("c1")).toBeDefined();
  });

  it("never removes another user's commitment", async () => {
    await otherRepos.fixedCommitments.save({ ...saved, userId: OTHER });
    expect(await removeCommitment(context, { id: "c1", version: 1 })).toMatchObject({ status: "error" });
    expect(await otherRepos.fixedCommitments.get("c1")).toBeDefined();
  });
});
