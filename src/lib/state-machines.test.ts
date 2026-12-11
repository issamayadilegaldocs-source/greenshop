import { describe, expect, it } from "vitest";
import {
  canTransitionDomainState,
  getAllowedNextStates,
  isTerminalState,
  stateLabel,
} from "./state-machines";

describe("V5 independent state machines (Order / Shipment / Collection)", () => {
  it("enforces valid transitions per domain independently", () => {
    expect(canTransitionDomainState("order", "PENDING_CONFIRMATION", "CONFIRMED")).toBe(true);
    expect(canTransitionDomainState("order", "PENDING_CONFIRMATION", "PACKED")).toBe(false);

    expect(canTransitionDomainState("shipment", "NOT_CREATED", "LABEL_CREATED")).toBe(true);
    expect(canTransitionDomainState("shipment", "NOT_CREATED", "DELIVERED")).toBe(false);

    expect(canTransitionDomainState("collection", "COD_DUE", "CARRIER_REPORTED_COLLECTED")).toBe(
      true,
    );
    expect(canTransitionDomainState("collection", "CARRIER_REPORTED_COLLECTED", "DISPUTED")).toBe(
      true,
    );
    expect(canTransitionDomainState("collection", "NOT_DUE", "REFUNDED")).toBe(false);
  });

  it("blocks terminal mutations unless explicit reopen is requested", () => {
    expect(isTerminalState("order", "COMPLETED")).toBe(true);
    expect(canTransitionDomainState("order", "COMPLETED", "REVIEW_REQUIRED", false)).toBe(false);
    expect(canTransitionDomainState("order", "COMPLETED", "REVIEW_REQUIRED", true)).toBe(true);

    expect(isTerminalState("collection", "RECONCILED")).toBe(true);
    expect(getAllowedNextStates("collection", "RECONCILED", false)).toEqual([]);
    expect(getAllowedNextStates("collection", "RECONCILED", true)).toContain("DISPUTED");
  });

  it("provides bilingual FR/AR labels for all three domains", () => {
    expect(stateLabel("order", "READY_TO_PACK", "fr")).toBe("Prête à emballer");
    expect(stateLabel("order", "READY_TO_PACK", "ar")).toBe("جاهزة للتغليف");
    expect(stateLabel("shipment", "HANDED_OVER", "fr")).toBe("Remise transporteur");
    expect(stateLabel("collection", "PARTIALLY_REMITTED", "fr")).toBe("Partiellement versé");
  });
});
