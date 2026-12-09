import { isValidProposal, type ProposedPreference } from "@/domain/clarification/condition-question";
import { normalizedText } from "@/domain/preferences/normalized-text";
import { correctPreference, statePreference } from "@/domain/preferences/preference-state";
import type { Id, Preference } from "@/domain/records";

const isOpen = (preference: Preference) => preference.status === "confirmed" || preference.status === "tentative";
const sameAs = (a: ProposedPreference, b: ProposedPreference) =>
  normalizedText(a.scope) === normalizedText(b.scope) &&
  normalizedText(a.description) === normalizedText(b.description);

const sameWindow = (a: ProposedPreference, b: ProposedPreference) =>
  a.preferredWindow?.start === b.preferredWindow?.start && a.preferredWindow?.end === b.preferredWindow?.end;

// A preference the user states is a user fact, so the preference rules confirm it at once (PRD US-05). One that
// equals an open preference is not saved twice; restated with a new window, it corrects that preference, which
// is returned as corrected next to its replacement (review of #87). Ids come from the message, so a retry finds
// its earlier records.
export function statedPreferences(
  stated: ProposedPreference[],
  context: { userId: Id; messageId: Id; existing: Preference[] },
): Preference[] {
  const kept: Preference[] = [];
  stated.forEach((proposal, index) => {
    if (!isValidProposal(proposal)) return;
    const input = { id: `${context.messageId}:preference:${index}`, userId: context.userId, ...proposal };
    // A repeat within this message is a plain duplicate; only a saved preference is corrected.
    if (kept.filter(isOpen).some((other) => sameAs(other, proposal))) return;
    const same = context.existing.filter(isOpen).find((other) => sameAs(other, proposal));
    if (same === undefined) {
      kept.push(statePreference(input));
      return;
    }
    // A restatement without a window, or with the same one, changes nothing.
    if (proposal.preferredWindow === undefined || sameWindow(same, proposal)) return;
    const corrected = correctPreference(same, input);
    if (corrected.kind === "corrected") kept.push(corrected.old, corrected.replacement);
  });
  return kept;
}
