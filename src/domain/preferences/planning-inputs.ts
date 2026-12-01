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

export function activeContexts(contexts: TemporaryContext[], now: string): TemporaryContext[] {
  void contexts;
  void now;
  throw new Error("not implemented");
}
