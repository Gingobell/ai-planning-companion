// Scopes and descriptions are compared trimmed and case-insensitive, so "Interview practice" and
// "interview practice " name the same thing in every preference rule.
export const normalizedText = (text: string): string => text.trim().toLowerCase();
