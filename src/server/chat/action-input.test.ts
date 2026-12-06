import { describe, expect, it } from "vitest";
import {
  parseBlockAnswer,
  parseMessage,
  parsePlanChangesAnswer,
  parseQuestionAnswer,
} from "@/server/chat/action-input";

const MESSAGE_ID = "0b6f3c8e-2f4a-4c1d-9e7b-5a6d8c9e0f12";
const SOMETHING_WRONG = { kind: "invalid", error: "Something went wrong. Please try again." };

describe("parseMessage: a typed message is checked before it is saved", () => {
  it("accepts a message and trims it", () => {
    expect(parseMessage({ text: "  Lab 5 is due Thursday  ", messageId: MESSAGE_ID })).toEqual({
      kind: "ok",
      value: { text: "Lab 5 is due Thursday", messageId: MESSAGE_ID },
    });
  });

  it("asks for text when the message is empty", () => {
    expect(parseMessage({ text: "   ", messageId: MESSAGE_ID })).toEqual({
      kind: "invalid",
      error: "Type a message first.",
    });
  });

  it("refuses a message over 2000 characters", () => {
    expect(parseMessage({ text: "a".repeat(2001), messageId: MESSAGE_ID })).toEqual({
      kind: "invalid",
      error: "Messages can be up to 2000 characters.",
    });
  });

  it("refuses text that is not a string and a message id that is not a UUID", () => {
    expect(parseMessage({ text: 1, messageId: MESSAGE_ID })).toEqual(SOMETHING_WRONG);
    expect(parseMessage({ text: "hi", messageId: "not-a-uuid" })).toEqual(SOMETHING_WRONG);
    expect(parseMessage(null)).toEqual(SOMETHING_WRONG);
  });
});

describe("parseQuestionAnswer: a button under an open question", () => {
  const press = { label: "Accept Fri, Dec 4", messageId: MESSAGE_ID, questionId: "msg-1:task:0:deadline" };

  it("accepts agrees and declines with the label as the message text", () => {
    expect(parseQuestionAnswer({ ...press, reply: "agrees" })).toEqual({
      kind: "ok",
      value: { text: "Accept Fri, Dec 4", messageId: MESSAGE_ID, questionId: press.questionId, reply: "agrees" },
    });
    expect(parseQuestionAnswer({ ...press, reply: "declines" })).toMatchObject({ kind: "ok" });
  });

  it("accepts temporary and recurring for a condition question", () => {
    const condition = { label: "Just today", messageId: MESSAGE_ID, questionId: "msg-1:condition:0" };
    expect(parseQuestionAnswer({ ...condition, reply: "temporary" })).toEqual({
      kind: "ok",
      value: { text: "Just today", messageId: MESSAGE_ID, questionId: condition.questionId, reply: "temporary" },
    });
    expect(parseQuestionAnswer({ ...condition, reply: "recurring" })).toMatchObject({ kind: "ok" });
  });

  it("refuses a question id or label that is not a string, and any other reply", () => {
    expect(parseQuestionAnswer({ ...press, questionId: { id: "x" }, reply: "agrees" })).toEqual(SOMETHING_WRONG);
    expect(parseQuestionAnswer({ ...press, label: 7, reply: "agrees" })).toEqual(SOMETHING_WRONG);
    expect(parseQuestionAnswer({ ...press, reply: "gave-date" })).toEqual(SOMETHING_WRONG);
  });
});

describe("parseBlockAnswer: Accept or Another time on a proposed block", () => {
  const press = {
    label: "Accept",
    messageId: MESSAGE_ID,
    blockId: "msg-1:task:0:block",
    start: "2026-11-24T18:00:00Z",
  };

  it("accepts accept and another-time", () => {
    expect(parseBlockAnswer({ ...press, reply: "accept" })).toEqual({
      kind: "ok",
      value: { text: "Accept", messageId: MESSAGE_ID, blockId: press.blockId, start: press.start, reply: "accept" },
    });
    expect(parseBlockAnswer({ ...press, reply: "another-time" })).toMatchObject({ kind: "ok" });
  });

  it("refuses a block id or start that is not a string, a start that is not an instant, and any other reply", () => {
    expect(parseBlockAnswer({ ...press, blockId: {}, reply: "accept" })).toEqual(SOMETHING_WRONG);
    expect(parseBlockAnswer({ ...press, start: 0, reply: "accept" })).toEqual(SOMETHING_WRONG);
    expect(parseBlockAnswer({ ...press, start: "tomorrow", reply: "accept" })).toEqual(SOMETHING_WRONG);
    expect(parseBlockAnswer({ ...press, blockId: "x".repeat(201), reply: "accept" })).toEqual(SOMETHING_WRONG);
    expect(parseBlockAnswer({ ...press, reply: "book" })).toEqual(SOMETHING_WRONG);
  });
});

describe("parsePlanChangesAnswer: Apply changes or Keep as is on a listed plan change (#17)", () => {
  const input = { label: "Apply changes", messageId: MESSAGE_ID, proposalId: "msg-1:proposal", reply: "confirm" };

  it("accepts confirm and decline with the label as the message text", () => {
    expect(parsePlanChangesAnswer(input)).toEqual({
      kind: "ok",
      value: { text: "Apply changes", messageId: MESSAGE_ID, proposalId: "msg-1:proposal", reply: "confirm" },
    });
    expect(parsePlanChangesAnswer({ ...input, label: "Keep as is", reply: "decline" })).toMatchObject({
      kind: "ok",
      value: { reply: "decline" },
    });
  });

  it("refuses a proposal id that is not a string, an empty label and any other reply", () => {
    expect(parsePlanChangesAnswer({ ...input, proposalId: 7 })).toEqual(SOMETHING_WRONG);
    expect(parsePlanChangesAnswer({ ...input, reply: "apply-some" })).toEqual(SOMETHING_WRONG);
    expect(parsePlanChangesAnswer({ ...input, messageId: "not-a-uuid" })).toEqual(SOMETHING_WRONG);
    expect(parsePlanChangesAnswer({ ...input, label: " " })).toEqual({
      kind: "invalid",
      error: "Type a message first.",
    });
  });
});
