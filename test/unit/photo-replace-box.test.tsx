import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReplaceAllPhotos } from "@/components/dashboard/property-photo-replace";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => async () => null, useAction: () => async () => null }));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => undefined }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const data = {
  property: { _id: "p1", address: "12 Palm Way" },
  photos: [
    { _id: "ph1", position: 0, url: "https://files.test/1.jpg" },
    { _id: "ph2", position: 1, url: "https://files.test/2.jpg" },
  ],
  assistant: { configured: true, spentUsd: 0, budgetUsd: 5 },
} as unknown as Parameters<typeof ReplaceAllPhotos>[0]["data"];

const image = (name: string) => new File([new Uint8Array(10)], name, { type: "image/jpeg" });

describe("the Replace all photos box on a small screen", () => {
  it("scrolls its middle while the title and both buttons stay in view, at every screen size", async () => {
    render(<ReplaceAllPhotos data={data} disabled={false} />);
    const files = Array.from({ length: 45 }, (_, i) => image(`p${i + 1}.jpg`));
    fireEvent.change(screen.getByLabelText("Choose the new photos"), { target: { files } });
    const box = await screen.findByRole("alertdialog");

    // Never taller than the screen; the box itself does not scroll, its middle does.
    const sized = box.className.split(/\s+/);
    expect(sized).toContain("max-h-[90dvh]");
    expect(sized).toContain("overflow-hidden");
    expect(sized).toContain("grid-rows-[auto_minmax(0,1fr)_auto]");
    // None of this is limited to one screen size, so the same holds on a desktop.
    expect(sized.filter((c) => /:(max-h|overflow|grid-rows)/.test(c))).toEqual([]);

    // Three rows: the title, the scrolling middle, and the buttons.
    const [header, body, footer] = Array.from(box.children);
    expect(box.children).toHaveLength(3);
    expect(header).toHaveAttribute("data-slot", "alert-dialog-header");
    expect(body).toBe(screen.getByTestId("replace-box-body"));
    expect(body.className.split(/\s+/)).toEqual(expect.arrayContaining(["min-h-0", "overflow-y-auto"]));
    expect(footer).toHaveAttribute("data-slot", "alert-dialog-footer");

    // Both buttons sit outside the scrolling part, so neither needs scrolling to reach.
    for (const name of ["Keep the current photos", /^Use these instead/]) {
      const button = within(box).getByRole("button", { name });
      expect(footer.contains(button)).toBe(true);
      expect(body.contains(button)).toBe(false);
    }

    // The photos scroll with the rest of the middle: one scrolling area, not one inside another.
    const list = within(body as HTMLElement).getByRole("list", { name: "New photos" });
    expect(list.className).not.toMatch(/overflow|max-h/);
    expect(within(list).getAllByRole("checkbox")).toHaveLength(45);
  });
});
