import { Temporal } from "temporal-polyfill";
import type { LocalWindow, Preference, TemporaryContext } from "@/domain/records";

const normalized = (text: string) => text.trim().toLowerCase();

// The scope that applies to every kind of work.
const EVERY_SCOPE = "all";

// Only what the user confirmed guides a plan; the assistant's tentative suggestions never do (PRD Section 6).
export function preferencesForPlanning(preferences: Preference[], scope: string): Preference[] {
  const wanted = normalized(scope);
  return preferences.filter(
    (preference) => preference.status === "confirmed" && [wanted, EVERY_SCOPE].includes(normalized(preference.scope)),
  );
}

export function preferredWindowFor(preferences: Preference[], scope: string): LocalWindow | undefined {
  void preferences;
  void scope;
  throw new Error("not implemented");
}

// A temporary condition applies from its start up to, not including, its end, then expires on its own
// (PRD Section 6). Instants are compared with Temporal, so "...:00Z" and "...:00.000Z" are the same moment.
export function activeContexts(contexts: TemporaryContext[], now: string): TemporaryContext[] {
  const at = Temporal.Instant.from(now);
  return contexts.filter(
    (context) =>
      Temporal.Instant.compare(Temporal.Instant.from(context.startsAt), at) <= 0 &&
      Temporal.Instant.compare(at, Temporal.Instant.from(context.endsAt)) < 0,
  );
}
