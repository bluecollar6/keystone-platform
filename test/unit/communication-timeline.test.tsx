import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";

const state = vi.hoisted(() => ({ comms: [] as unknown[] }));
vi.mock("convex/react", () => ({ useQuery: () => state.comms, useMutation: () => vi.fn() }));
afterEach(() => cleanup());

it("labels a recipient's copy of a newsletter, and leaves other emails as they were", () => {
  state.comms = [
    { _id: "c1", channel: "email", direction: "outbound", subject: "March market update", status: "sent", newsletterId: "n1", createdAt: 2 },
    { _id: "c2", channel: "email", direction: "outbound", subject: "Saturday showing", status: "sent", createdAt: 1 },
  ];
  render(<CommunicationTimeline contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByText("Newsletter: March market update")).toBeInTheDocument();
  expect(screen.getByText("Saturday showing")).toBeInTheDocument();
  expect(screen.queryByText("Newsletter: Saturday showing")).toBeNull();
});
