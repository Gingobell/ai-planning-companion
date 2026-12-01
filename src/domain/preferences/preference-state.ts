import type { Preference } from "@/domain/records";

// What a new preference says; its status and source come from how it arrived.
export type NewPreference = Pick<Preference, "id" | "userId" | "description" | "scope" | "preferredWindow">;

export type PreferenceResult =
  | { kind: "updated"; preference: Preference }
  | { kind: "unchanged"; preference: Preference }
  | { kind: "rejected"; reason: "closed" | "previously-removed" };

export type CorrectionResult =
  { kind: "corrected"; old: Preference; replacement: Preference } | { kind: "rejected"; reason: "closed" };

// Something the user said about how they work is a user fact, so it is confirmed at once (PRD US-05).
export function statePreference(input: NewPreference): Preference {
  return { ...input, version: 0, status: "confirmed", source: "user-stated" };
}

// The assistant's own inference stays tentative until the user confirms it (PRD Section 6).
export function suggestPreference(input: NewPreference, existing: Preference[]): PreferenceResult {
  void existing;
  return { kind: "updated", preference: { ...input, version: 0, status: "tentative", source: "confirmed-inference" } };
}

function withStatus(preference: Preference, status: Preference["status"]): PreferenceResult {
  return preference.status === status
    ? { kind: "unchanged", preference }
    : { kind: "updated", preference: { ...preference, status } };
}

export function confirmPreference(preference: Preference): PreferenceResult {
  return withStatus(preference, "confirmed");
}

export function declinePreference(preference: Preference): PreferenceResult {
  return withStatus(preference, "removed");
}

export function removePreference(preference: Preference): PreferenceResult {
  return withStatus(preference, "removed");
}

// The old preference points at its replacement, which holds the user's corrected words.
export function correctPreference(preference: Preference, replacement: NewPreference): CorrectionResult {
  return {
    kind: "corrected",
    old: { ...preference, status: "corrected", supersededBy: replacement.id },
    replacement: statePreference(replacement),
  };
}
