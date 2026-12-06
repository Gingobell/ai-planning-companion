// Places overlapping items of one day side by side. Each item gets the first lane that is free at its start;
// touching edges (one ends at 10:00, the next starts at 10:00) do not overlap, so they share a lane.

export interface Span {
  startMinute: number;
  endMinute: number;
}

export interface Lanes<T> {
  placed: { item: T; lane: number }[];
  laneCount: number;
}

export function assignLanes<T extends Span>(items: T[]): Lanes<T> {
  const sorted = [...items].sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
  const laneEnds: number[] = [];
  const placed = sorted.map((item) => {
    const free = laneEnds.findIndex((end) => end <= item.startMinute);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = item.endMinute;
    return { item, lane };
  });
  return { placed, laneCount: Math.max(1, laneEnds.length) };
}
