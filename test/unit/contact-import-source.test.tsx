import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ImportContactsPage from "@/app/(dashboard)/dashboard/contacts/import/page";
import { autoMapHeaders, contactForSaving, mapContactRow, unrecognisedSources } from "@/lib/contact-import";

const mocks = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: mocks.query }),
  useMutation: () => mocks.mutation,
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: () => undefined,
}));
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  mocks.query.mockResolvedValue({ contactAddressImport: true });
  mocks.mutation.mockImplementation(async ({ contacts }: { contacts: unknown[] }) => ({ created: contacts.length, skipped: 0, merged: 0, errors: [] }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

function choose(csv: string) {
  const file = new File([csv], "contacts.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => csv });
  fireEvent.change(screen.getByLabelText("Choose contact file"), { target: { files: [file] } });
}
/** Choose an option in an open menu the way a mouse does: press, release, click. */
function pick(option: HTMLElement) {
  fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 });
  fireEvent.mouseDown(option, { button: 0 });
  fireEvent.pointerUp(option, { pointerType: "mouse", button: 0 });
  fireEvent.mouseUp(option, { button: 0 });
  fireEvent.click(option);
}
const preview = () => within(screen.getByRole("list", { name: "Contact preview" }));
// The one mutation mock serves both the import and the onboarding step; only the import's calls carry contacts.
const sent = () => mocks.mutation.mock.calls.flatMap(([args]) => (args as { contacts?: { primaryName: string; source?: string }[] }).contacts ?? []);

it("a Source column in the product's words, in any case, is shown and saved as the same source; one it does not know says so", async () => {
  render(<ImportContactsPage />);
  choose([
    "Name,Email,Source",
    "Ann Able,ann@example.test,Referral",
    "Bo Best,bo@example.test,REFERRAL",
    "Cy Cole,cy@example.test,open house",
    "Di Dunn,di@example.test,Social_Media",
    "Ed Eve,ed@example.test,I already knew them",
    "Flo Fox,flo@example.test,Friend of Bob",
  ].join("\n"));
  // Every column is recognised, so the screen goes straight to the review.
  expect(await screen.findByRole("heading", { name: "Review your contacts" })).toBeInTheDocument();
  expect(preview().getAllByText("Source: Referral")).toHaveLength(2);
  expect(preview().getByText("Source: Open house")).toBeInTheDocument();
  expect(preview().getByText("Source: Social media")).toBeInTheDocument();
  expect(preview().getByText("Source: I already knew them")).toBeInTheDocument();
  expect(preview().getByText("Source: not recognised (“Friend of Bob”), will be left empty")).toBeInTheDocument();
  expect(screen.getByText(/1 source in this file is not one we recognise, so it will be left empty/)).toBeInTheDocument();
  // Keeping the ones already there (the default) changes nobody, so nothing more needs saying.
  expect(screen.queryByText(/saved for new contacts only/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Import 6 contacts" }));
  expect(await screen.findByRole("heading", { name: "6 contacts saved" })).toBeInTheDocument();
  expect(Object.fromEntries(sent().map((contact) => [contact.primaryName, contact.source]))).toEqual({
    "Ann Able": "referral",
    "Bo Best": "referral",
    "Cy Cole": "openHouse",
    "Di Dunn": "socialMedia",
    "Ed Eve": "manual",
    "Flo Fox": undefined,
  });
  expect(sent().find((contact) => contact.primaryName === "Flo Fox")).not.toHaveProperty("source");
  expect(screen.getByText("1 source was not recognised and left empty. You can set how you met on each contact.")).toBeInTheDocument();
});

it("a “How you met” column matched by hand to Source is shown and saved the same way, and merging says who keeps theirs", async () => {
  render(<ImportContactsPage />);
  // "Met through" is not a name the importer knows, so it waits on the matching step.
  choose(["Name,Email,Met through", "Ann Able,ann@example.test,referral", "Bo Best,bo@example.test,Website", "Cy Cole,cy@example.test,Billboard"].join("\n"));
  expect(await screen.findByText(/matched 2 of 3 columns/)).toHaveTextContent("Met through");
  fireEvent.click(screen.getByLabelText("Contact field for Met through"));
  pick(await screen.findByRole("option", { name: "Source" }));
  await waitFor(() => expect(screen.getByLabelText("Contact field for Met through")).toHaveTextContent("Source"));
  // Fill in what is missing for people already here.
  fireEvent.click(screen.getByText("Keep the one I already have"));
  pick(await screen.findByRole("option", { name: "Fill in anything that is missing" }));
  fireEvent.click(screen.getByRole("button", { name: "Review contacts" }));

  expect(preview().getByText("Source: Referral")).toBeInTheDocument();
  expect(preview().getByText("Source: Website")).toBeInTheDocument();
  expect(preview().getByText("Source: not recognised (“Billboard”), will be left empty")).toBeInTheDocument();
  expect(screen.getByText("The source is saved for new contacts only. People already in your contacts keep the source they have.")).toBeInTheDocument();

  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Import 3 contacts" })); });
  expect(await screen.findByRole("heading", { name: "3 contacts saved" })).toBeInTheDocument();
  expect(sent().map((contact) => contact.source)).toEqual(["referral", "website", undefined]);
});

it("the product's own column name, How you met, is matched to Source without asking", () => {
  const headers = ["Name", "How you met"];
  const mapping = autoMapHeaders(headers);
  expect(mapping["How you met"]).toBe("source");
  const contact = mapContactRow(headers, ["Ann", "Open House"], mapping);
  expect(contact.source).toBe("Open House");
  expect(contactForSaving(contact)).toEqual({ primaryName: "Ann", source: "openHouse" });
  expect(contactForSaving({ primaryName: "Bo", source: "Billboard" })).toEqual({ primaryName: "Bo" });
  expect(unrecognisedSources([{ primaryName: "A", source: "Billboard" }, { primaryName: "B", source: "other" }, { primaryName: "C" }])).toBe(1);
});
