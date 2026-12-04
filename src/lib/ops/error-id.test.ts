import { expect, it } from "vitest";
import { errorId } from "./error-id";

it("gives one stable reference per message, without exposing it", () => {
  expect(errorId(new Error("secret table x"))).toBe(errorId({ message: "secret table x" }));
  expect(errorId(new Error("a"))).not.toBe(errorId(new Error("b")));
  expect(errorId("secret")).toMatch(/^E-[0-9a-f]{8}$/);
});
