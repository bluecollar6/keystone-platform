import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";

const state = vi.hoisted(() => ({ comms: [] as unknown[] }));
vi.mock("convex/react", () => ({ useQuery: () => state.comms, useMutation: () => vi.fn() }));
afterEach(() => cleanup());

it("an email whose outcome is not known says so in words, never as sent; the other statuses are as stored", () => {
  state.comms = [
    { _id: "c1", channel: "email", direction: "outbound", subject: "Welcome", status: "unconfirmed", createdAt: 2 },
    { _id: "c2", channel: "email", direction: "outbound", subject: "Hello", status: "sent", createdAt: 1 },
  ];
  render(<CommunicationTimeline contactId={"contact" as Id<"contacts">} />);
  expect(screen.getByText("Could not be confirmed")).toBeInTheDocument();
  expect(screen.queryByText("unconfirmed")).toBeNull();
  expect(screen.getAllByText("sent")).toHaveLength(1);
});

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
