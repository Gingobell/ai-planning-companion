import { preferredWindowFor } from "@/domain/preferences/planning-inputs";
import type { Id, LocalWindow, Preference, Task } from "@/domain/records";

// The time of day to try first for each task, from confirmed preferences only (PRD US-05): the one for the
// task's scope, else one for every scope. Read from saved preferences each time, never from messages, so a
// corrected or removed preference stops applying at once. Scheduling treats it as a wish (recommendTimeBlock).
export function preferredWindowsFor(tasks: Task[], preferences: Preference[]): Partial<Record<Id, LocalWindow>> {
  const windows: Partial<Record<Id, LocalWindow>> = {};
  for (const task of tasks) {
    const window = preferredWindowFor(preferences, task.preferenceScope ?? "all");
    if (window !== undefined) windows[task.id] = window;
  }
  return windows;
}
