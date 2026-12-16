import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DealCard } from "@/components/dashboard/deal-card";
import type { DealRow } from "@/hooks/use-deal-pages";

/**
 * A finished deal's card speaks of its checklist in the past, so a closed deal with items never ticked does not read as
 * work still to do; an open one keeps the count of what is done. A closed deal's planned day says it had been planned.
 */

afterEach(cleanup);

const deal = (more: Partial<DealRow>) =>
  ({ _id: "t1", propertyAddress: "12 Palm Way", status: "active", done: 3, total: 20, late: 0, ...more }) as DealRow;
const card = (more: Partial<DealRow>) =>
  render(
    <ul>
      <DealCard deal={deal(more)} today="2026-12-15" about="Maria Lopez · Buyer" />
    </ul>,
  );

it("a closed or canceled deal says how many items were ticked; an open or pending one, how many are done", () => {
  for (const status of ["closed", "canceled"] as const) {
    const view = card({ status, closingDate: Date.parse("2026-11-01") });
    expect(screen.getByRole("listitem")).toHaveTextContent("3 of 20 checklist items were ticked");
    expect(screen.getByRole("listitem")).not.toHaveTextContent("checklist items done");
    view.unmount();
  }
  for (const status of ["active", "pending"] as const) {
    const view = card({ status });
    expect(screen.getByRole("listitem")).toHaveTextContent("3 of 20 checklist items done");
    expect(screen.getByRole("listitem")).not.toHaveTextContent("were ticked");
    view.unmount();
  }
});

it("with no checklist it says so, open or finished", () => {
  for (const status of ["active", "closed"] as const) {
    const view = card({ status, done: 0, total: 0 });
    expect(screen.getByRole("listitem")).toHaveTextContent("No checklist items");
    view.unmount();
  }
});

it("a deal closed on another day than planned says the day it had been planned for", () => {
  card({ status: "closed", closingDate: Date.parse("2027-01-21"), closedAt: new Date(2026, 11, 14, 15, 0).getTime() });
  expect(screen.getByRole("listitem")).toHaveTextContent("Had been planned for Jan 21, 2027");
});
