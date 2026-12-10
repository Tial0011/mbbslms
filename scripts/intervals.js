/**
 * Listened-audio interval maths, shared by the player and the tests.
 * The server accepts at most 100 intervals per request and rejects any single
 * interval longer than 180 seconds, so the client merges and splits first.
 */

const round = (value) => Math.round(value * 1000) / 1000;

/** Merge overlapping/touching intervals and clamp them to the recording. */
export function mergeIntervals(intervals, durationSeconds = Infinity) {
  const values = intervals
    .filter((interval) => Number.isFinite(interval.start) && Number.isFinite(interval.end))
    .map((interval) => ({
      start: Math.max(0, round(interval.start)),
      end: Math.min(durationSeconds, round(interval.end)),
    }))
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const merged = [];
  for (const interval of values) {
    const previous = merged.at(-1);
    if (!previous || interval.start > previous.end) merged.push({ ...interval });
    else previous.end = Math.max(previous.end, interval.end);
  }
  return merged;
}

/** Total listened seconds, counting each second once. */
export function uniqueSeconds(intervals) {
  return round(intervals.reduce((total, interval) => total + (interval.end - interval.start), 0));
}

/** Split long runs so every interval stays within the server's per-call limit. */
export function splitIntervals(intervals, maxSeconds = 120) {
  const parts = [];
  for (const interval of intervals) {
    let start = interval.start;
    while (interval.end - start > maxSeconds) {
      parts.push({ start: round(start), end: round(start + maxSeconds) });
      start += maxSeconds;
    }
    if (interval.end > start) parts.push({ start: round(start), end: round(interval.end) });
  }
  return parts;
}

/** The payload the progress endpoint expects. */
export function progressPayload(intervals, durationSeconds, { maxIntervals = 100, maxSeconds = 120 } = {}) {
  const merged = mergeIntervals(intervals, durationSeconds);
  const split = splitIntervals(merged, maxSeconds);
  return split.slice(-maxIntervals);
}
