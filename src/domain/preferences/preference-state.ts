import type { Preference } from "@/domain/records";

// What a new preference says; its status and source come from how it arrived.
export type NewPreference = Pick<Preference, "id" | "userId" | "description" | "scope" | "preferredWindow">;

export type PreferenceResult =
  | { kind: "updated"; preference: Preference }
  | { kind: "unchanged"; preference: Preference }
  | { kind: "rejected"; reason: "closed" | "previously-removed" };

export type CorrectionResult =
  | { kind: "corrected"; old: Preference; replacement: Preference }
  | { kind: "rejected"; reason: "closed" };

export function statePreference(input: NewPreference): Preference {
  void input;
  throw new Error("not implemented");
}

export function suggestPreference(input: NewPreference, existing: Preference[]): PreferenceResult {
  void input;
  void existing;
  throw new Error("not implemented");
}

export function confirmPreference(preference: Preference): PreferenceResult {
  void preference;
  throw new Error("not implemented");
}

export function declinePreference(preference: Preference): PreferenceResult {
  void preference;
  throw new Error("not implemented");
}

export function removePreference(preference: Preference): PreferenceResult {
  void preference;
  throw new Error("not implemented");
}

export function correctPreference(preference: Preference, replacement: NewPreference): CorrectionResult {
  void preference;
  void replacement;
  throw new Error("not implemented");
}
