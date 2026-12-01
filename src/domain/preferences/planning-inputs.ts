import type { LocalWindow, Preference, TemporaryContext } from "@/domain/records";

export function preferencesForPlanning(preferences: Preference[], scope: string): Preference[] {
  void preferences;
  void scope;
  throw new Error("not implemented");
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
