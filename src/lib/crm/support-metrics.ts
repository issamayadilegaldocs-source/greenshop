export type TicketTimes = {
  created_at: string;
  due_at: string;
  first_response_at: string | null;
  resolved_at: string | null;
  reopened_count: number;
  satisfaction: number | null;
};

const average = (values: number[]) =>
  values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
const hours = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 3_600_000;

/** Null means nothing to measure yet. */
export function supportMetrics(tickets: TicketTimes[]) {
  const answered = tickets.filter((t) => t.first_response_at);
  return {
    firstResponseHours: average(answered.map((t) => hours(t.created_at, t.first_response_at!))),
    resolutionHours: average(
      tickets.filter((t) => t.resolved_at).map((t) => hours(t.created_at, t.resolved_at!)),
    ),
    answeredInTimePct: answered.length
      ? Math.round(
          (answered.filter((t) => t.first_response_at! <= t.due_at).length / answered.length) * 100,
        )
      : null,
    reopened: tickets.filter((t) => t.reopened_count > 0).length,
    satisfaction: average(tickets.flatMap((t) => (t.satisfaction ? [t.satisfaction] : []))),
  };
}
