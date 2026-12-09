import { describe, expect, it } from "vitest";
import {
  MAX_COMMITMENTS_PER_MESSAGE,
  statedCommitments,
  type CommitmentContext,
  type ExtractedCommitment,
} from "@/domain/capture/stated-commitments";

const context: CommitmentContext = {
  userId: "user-1",
  messageId: "msg-1",
  timeZone: "America/Los_Angeles",
  now: "2026-12-08T18:00:00Z", // Tuesday 10:00 in Los Angeles
  maxTitleLength: 20,
};

const seminar: ExtractedCommitment = { title: "Seminar", localDate: "2026-12-15", start: "14:00", end: "16:00" };

describe("statedCommitments: commitments the user states in chat (#104)", () => {
  it("saves a commitment at its local times in the user's timezone, with an id from the message", () => {
    expect(statedCommitments([seminar], context)).toEqual([
      {
        id: "msg-1:commitment:0",
        userId: "user-1",
        version: 0,
        title: "Seminar",
        start: "2026-12-15T22:00:00Z",
        end: "2026-12-16T00:00:00Z",
      },
    ]);
  });

  it("leaves out a date or time that does not exist, and an end that is not after the start", () => {
    const wrong: ExtractedCommitment[] = [
      { ...seminar, localDate: "2026-02-30" },
      { ...seminar, start: "25:00" },
      { ...seminar, end: "24:00" },
      { ...seminar, start: "16:00", end: "14:00" },
      { ...seminar, end: "14:00" },
    ];
    expect(statedCommitments(wrong, context)).toEqual([]);
  });

  it("leaves out a commitment that has already ended or is more than ten years ahead", () => {
    const ended = { ...seminar, localDate: "2026-12-08", start: "08:00", end: "09:00" };
    const farAway = { ...seminar, localDate: "2040-12-15" };
    expect(statedCommitments([ended, farAway], context)).toEqual([]);
  });

  it("keeps a commitment that is under way, since it still blocks the rest of its time", () => {
    const now = { ...seminar, localDate: "2026-12-08", start: "09:00", end: "11:00" };
    expect(statedCommitments([now], context).map((commitment) => commitment.id)).toEqual(["msg-1:commitment:0"]);
  });

  it("keeps each commitment's position in its id when an earlier one is left out", () => {
    const ids = statedCommitments([{ ...seminar, end: "13:00" }, seminar], context).map((c) => c.id);
    expect(ids).toEqual(["msg-1:commitment:1"]);
  });

  it("trims the title, cuts it to the longest allowed, and saves no title when it is empty", () => {
    const [long, empty] = statedCommitments(
      [
        { ...seminar, title: "  Weekly research group meeting  " },
        { ...seminar, localDate: "2026-12-16", title: "   " },
      ],
      context,
    );
    expect(long?.title).toBe("Weekly research grou");
    expect(empty).not.toHaveProperty("title");
  });

  it(`saves at most ${MAX_COMMITMENTS_PER_MESSAGE} commitments from one message`, () => {
    const many = Array.from({ length: MAX_COMMITMENTS_PER_MESSAGE + 2 }, (_, day) => ({
      ...seminar,
      localDate: `2026-12-${String(10 + day).padStart(2, "0")}`,
    }));
    expect(statedCommitments(many, context)).toHaveLength(MAX_COMMITMENTS_PER_MESSAGE);
  });
});
