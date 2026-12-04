type Finding = {
  check_key: string;
  status: string;
  severity: string;
  resolution_status: string;
  created_at: string;
};

const RANK = ["critique", "majeur", "moyen", "mineur", "information"];
const OPEN = ["open", "assigned", "in_progress"];

/**
 * The newest result of each check, kept when it still shows a problem someone must handle.
 * A check that was not run or not configured is not an alert.
 */
export function openAlerts<T extends Finding>(findings: readonly T[]): T[] {
  const latest = new Map<string, T>();
  for (const f of findings) {
    const seen = latest.get(f.check_key);
    if (!seen || f.created_at > seen.created_at) latest.set(f.check_key, f);
  }
  return [...latest.values()]
    .filter(
      (f) => ["ERREUR", "A_SURVEILLER"].includes(f.status) && OPEN.includes(f.resolution_status),
    )
    .sort((a, b) => RANK.indexOf(a.severity) - RANK.indexOf(b.severity));
}
