import { Temporal } from "temporal-polyfill";
import { z } from "zod";

// Argument checks shared by server actions, which are public endpoints that anyone signed in can call with any
// arguments (Definition of Done item 7).

export const MAX_ID_LENGTH = 200;

const isInstant = (value: string) => {
  try {
    Temporal.Instant.from(value);
    return true;
  } catch {
    return false;
  }
};

// The id of a saved record. Ownership is checked by the scoped repositories, not here.
export const recordId = z.string().min(1).max(MAX_ID_LENGTH);

// An ISO 8601 instant such as "2026-12-04T17:00:00Z".
export const instant = z.string().max(64).refine(isInstant);
