import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ContactsLayout from "@/app/(dashboard)/dashboard/contacts/layout";
import ContactsPage from "@/app/(dashboard)/dashboard/contacts/page";
import ContactDetailPage from "@/app/(dashboard)/dashboard/contacts/[id]/page";

const route = vi.hoisted(() => ({ segment: null as string | null, params: {} as Record<string, string>, mounts: 0 }));

vi.mock("next/navigation", () => ({
  useSelectedLayoutSegment: () => route.segment,
  useParams: () => route.params,
}));
vi.mock("@/components/dashboard/contact-workspace", async () => {
  const { useEffect } = await import("react");
  return {
    ContactWorkspace: ({ selectedId }: { selectedId?: string }) => {
      useEffect(() => {
        route.mounts++;
      }, []);
      return <p>Contacts screen{selectedId ? ` with ${selectedId} open` : ""}</p>;
    },
  };
});

afterEach(() => {
  cleanup();
  route.segment = null;
  route.params = {};
  route.mounts = 0;
});

describe("the Contacts routes share one screen", () => {
  it("draws the list on the Contacts page and the person on theirs, without starting the screen again", () => {
    const { rerender } = render(<ContactsLayout><ContactsPage /></ContactsLayout>);
    expect(screen.getByText("Contacts screen")).toBeInTheDocument();

    route.segment = "c42";
    route.params = { id: "c42" };
    rerender(<ContactsLayout><ContactDetailPage /></ContactsLayout>);
    expect(screen.getByText("Contacts screen with c42 open")).toBeInTheDocument();

    route.segment = null;
    route.params = {};
    rerender(<ContactsLayout><ContactsPage /></ContactsLayout>);
    expect(screen.getByText("Contacts screen")).toBeInTheDocument();
    expect(route.mounts).toBe(1);
  });

  it("leaves the import page to itself", () => {
    route.segment = "import";
    render(<ContactsLayout><p>Import page</p></ContactsLayout>);
    expect(screen.getByText("Import page")).toBeInTheDocument();
    expect(screen.queryByText(/Contacts screen/)).not.toBeInTheDocument();
  });

  it("leaves the two pages empty, since the layout draws them", () => {
    expect(ContactsPage()).toBeNull();
    expect(ContactDetailPage()).toBeNull();
  });
});
