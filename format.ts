const parts = (ms: number): { h: number; m: number; s: number } => {
  const total = Math.floor(ms / 1000);
  return {
    h: Math.floor(total / 3600),
    m: Math.floor(total / 60) % 60,
    s: total % 60,
  };
};

const pad = (value: number): string => String(value).padStart(2, "0");

/** A running clock: 0:07, 4:31, 1:02:09. */
export function formatClock(ms: number): string {
  const { h, m, s } = parts(ms);
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Time already spent, no more exact than it is useful: 42s, 4m, 1h 5m. */
export function formatDuration(ms: number): string {
  const { h, m, s } = parts(ms);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return m > 0 ? `${m}m` : `${s}s`;
}
