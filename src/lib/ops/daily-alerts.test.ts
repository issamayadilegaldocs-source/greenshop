import { expect, it } from "vitest";
import { openAlerts } from "./daily-alerts";

const f = (
  check_key: string,
  status: string,
  severity: string,
  created_at: string,
  resolution_status = "open",
) => ({ check_key, status, severity, created_at, resolution_status });

it("keeps the latest open problem of each check, worst first", () => {
  const out = openAlerts([
    f("fixed", "ERREUR", "critique", "1"),
    f("fixed", "OK", "information", "2"),
    f("low", "A_SURVEILLER", "mineur", "2"),
    f("bad", "ERREUR", "critique", "2"),
    f("done", "ERREUR", "majeur", "2", "accepted"),
    f("untested", "NON_TESTE", "information", "2"),
  ]);
  expect(out.map((x) => x.check_key)).toEqual(["bad", "low"]);
});
