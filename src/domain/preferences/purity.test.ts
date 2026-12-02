import { describe, expect, it } from "vitest";
import type { Preference, TemporaryContext } from "@/domain/records";
import { activeContexts, preferencesForPlanning, preferredWindowFor } from "@/domain/preferences/planning-inputs";
import {
  confirmPreference,
  correctPreference,
  declinePreference,
  removePreference,
  statePreference,
  suggestPreference,
  type NewPreference,
} from "@/domain/preferences/preference-state";

const draft: NewPreference = {
  id: "pref-new",
  userId: "user-1",
  description: "Writing in the morning",
  scope: "writing",
  preferredWindow: { start: "08:00", end: "10:00" },
};

const tentative: Preference = {
  ...draft,
  id: "pref-1",
  version: 1,
  status: "tentative",
  source: "confirmed-inference",
};
const removed: Preference = { ...tentative, id: "pref-2", status: "removed" };

const context: TemporaryContext = {
  id: "context-1",
  userId: "user-1",
  version: 1,
  description: "Travelling",
  startsAt: "2026-12-01T08:00:00Z",
  endsAt: "2026-12-03T08:00:00Z",
};

describe("AC6: preference rules never mutate their inputs", () => {
  it.each([
    ["statePreference", () => statePreference(draft)],
    ["suggestPreference", () => suggestPreference(draft, [tentative, removed])],
    ["confirmPreference", () => confirmPreference(tentative)],
    ["declinePreference", () => declinePreference(tentative)],
    ["removePreference", () => removePreference(tentative)],
    ["correctPreference", () => correctPreference(tentative, draft)],
    ["preferencesForPlanning", () => preferencesForPlanning([tentative, removed], "writing")],
    ["preferredWindowFor", () => preferredWindowFor([tentative], "writing")],
    ["activeContexts", () => activeContexts([context], "2026-12-02T00:00:00Z")],
  ])("%s leaves its inputs unchanged", (_name, call) => {
    const before = structuredClone({ draft, tentative, removed, context });
    call();
    expect({ draft, tentative, removed, context }).toEqual(before);
  });
});
