import type { Id, LocalWindow, Preference, Task } from "@/domain/records";

export function preferredWindowsFor(tasks: Task[], preferences: Preference[]): Partial<Record<Id, LocalWindow>> {
  void tasks;
  void preferences;
  throw new Error("not implemented");
}
