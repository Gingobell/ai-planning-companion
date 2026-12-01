import { Temporal } from "temporal-polyfill";
import type { LocalWindow, Preference, TemporaryContext } from "@/domain/records";
import { normalizedText } from "@/domain/preferences/normalized-text";

const normalized = normalizedText;

// The scope that applies to every kind of work.
const EVERY_SCOPE = "all";

// Only what the user confirmed guides a plan; the assistant's tentative suggestions never do (PRD Section 6).
export function preferencesForPlanning(preferences: Preference[], scope: string): Preference[] {
  const wanted = normalized(scope);
  return preferences.filter(
    (preference) => preference.status === "confirmed" && [wanted, EVERY_SCOPE].includes(normalized(preference.scope)),
  );
}

// The time of day to try first for this kind of work, from confirmed preferences only; one for this exact
// scope wins over one for every scope. Scheduling treats it as a wish: fixed commitments and the deadline
// still decide (recommendTimeBlock), so a preference never overrides them (PRD Section 6).
export function preferredWindowFor(preferences: Preference[], scope: string): LocalWindow | undefined {
  const usable = preferencesForPlanning(preferences, scope).filter((p) => p.preferredWindow !== undefined);
  const exact = usable.find((preference) => normalized(preference.scope) === normalized(scope));
  return (exact ?? usable[0])?.preferredWindow;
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
