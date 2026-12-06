import { isValidProposal, type ProposedPreference } from "@/domain/clarification/condition-question";
import { normalizedText } from "@/domain/preferences/normalized-text";
import { statePreference } from "@/domain/preferences/preference-state";
import type { Id, Preference } from "@/domain/records";

const isOpen = (preference: Preference) => preference.status === "confirmed" || preference.status === "tentative";
const sameAs = (a: ProposedPreference, b: ProposedPreference) =>
  normalizedText(a.scope) === normalizedText(b.scope) &&
  normalizedText(a.description) === normalizedText(b.description);

// A preference the user states is a user fact, so the preference rules confirm it at once (PRD US-05). One that
// equals an open preference is not saved twice; ids come from the message, so a retry finds its earlier records.
export function statedPreferences(
  stated: ProposedPreference[],
  context: { userId: Id; messageId: Id; existing: Preference[] },
): Preference[] {
  const kept: Preference[] = [];
  stated.forEach((proposal, index) => {
    if (!isValidProposal(proposal)) return;
    if ([...context.existing.filter(isOpen), ...kept].some((other) => sameAs(other, proposal))) return;
    kept.push(statePreference({ id: `${context.messageId}:preference:${index}`, userId: context.userId, ...proposal }));
  });
  return kept;
}
