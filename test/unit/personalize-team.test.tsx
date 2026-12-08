import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { toast } from "sonner";
import { PersonalizeForm } from "@/components/dashboard/personalize-form";

const state = vi.hoisted(() => ({
  saved: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
const went = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (to: string) => went.to.push(to) }) }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    return state.results[name] ?? null;
  };
  return { useMutation: call, useAction: call };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "personalize:get" ? state.saved : undefined,
}));
// The browser's picture handling is not available in tests; stand in for it.
vi.mock("@/lib/design-image", () => ({
  loadBitmap: async () => null,
  prepareLogo: async () => new Blob(["logo"], { type: "image/png" }),
  prepareHeadshot: async () => new Blob(["face"], { type: "image/jpeg" }),
  preparePastPost: async () => ({ picture: { arrayBuffer: async () => new ArrayBuffer(4) }, colors: new Map() }),
  pictureForPdf: async () => null,
  cropPicture: async () => new Blob(["cut"], { type: "image/png" }),
}));
vi.mock("@/lib/pdf-picture", () => ({ pdfPageToPicture: async () => null }));

function saved(overrides: Record<string, unknown> = {}) {
  return {
    name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty",
    licenseNumber: "", website: "", accentColor: "#17403a", secondColor: null, fontStyle: "clean", postLayout: "band",
    logoUrl: null, headshotUrl: null, lookSummary: "",
    look: { configured: true, estimateUsd: 0.15, minPosts: 3, maxPosts: 10 },
    flyerShowPrice: true, flyerSmallPrint: "", writingStyle: null, descriptionLength: "medium", closingLine: "",
    avoidWords: [], hashtags: "", saved: true,
    ...overrides,
  };
}

const called = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);

beforeEach(() => {
  let made = 0;
  URL.createObjectURL = vi.fn(() => `blob:test-${made++}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.saved = undefined;
  state.calls = [];
  state.results = {};
  went.to = [];
});

const TEAM = {
  teamName: "The Palmetto Group",
  teamMembers: [{ name: "Jordan Lee", phone: "(239) 555-0101", email: "jordan@example.com" }, { name: "Riley Park" }],
};

describe("the team on Personalize's Contact line", () => {
  it("shows the saved team; adding a person moves to their name; one Save keeps the team with everything else", async () => {
    state.saved = saved(TEAM);
    render(<PersonalizeForm />);
    const team = within(screen.getByRole("group", { name: "Your team (optional)" }));
    expect(team.getByLabelText("Team name")).toHaveValue("The Palmetto Group");
    expect(team.getAllByLabelText("Their name").map((box) => (box as HTMLInputElement).value)).toEqual(["Jordan Lee", "Riley Park"]);
    expect(team.getByText("Person 2")).toBeInTheDocument();

    fireEvent.click(team.getByRole("button", { name: "Add a person" }));
    const boxes = team.getAllByLabelText("Their name");
    expect(boxes).toHaveLength(3);
    expect(document.activeElement).toBe(boxes[2]);
    fireEvent.change(boxes[2], { target: { value: " Casey Moore " } });
    fireEvent.change(team.getAllByLabelText("Their email (optional)")[2], { target: { value: "casey@example.com" } });
    fireEvent.click(team.getByRole("button", { name: "Remove Riley Park" }));
    // A row left completely blank is dropped quietly.
    fireEvent.click(team.getByRole("button", { name: "Add a person" }));
    fireEvent.change(screen.getByLabelText("Brokerage"), { target: { value: "Changed Realty" } });

    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    expect(called("personalize:save")[0]).toMatchObject({
      brokerageName: "Changed Realty",
      teamName: "The Palmetto Group",
      teamMembers: [
        { name: "Jordan Lee", phone: "(239) 555-0101", email: "jordan@example.com" },
        { name: "Casey Moore", phone: "", email: "casey@example.com" },
      ],
    });
    expect((called("personalize:save")[0] as { teamMembers: object[] }).teamMembers[0]).not.toHaveProperty("key");
  });

  it("says plainly the team is only kept, never printed or contacted, and has no native checks that could block Save", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    // The reassurance is the first thing in the block, in plain text rather than small grey text.
    const kept = screen.getByText("Kept on file only. It is not printed on your flyers, pictures or posts, and nobody listed is sent anything.");
    expect(kept).toHaveClass("text-foreground");
    expect(kept).not.toHaveClass("text-muted-foreground");
    expect(screen.getByRole("heading", { name: "Your team (optional)" }).nextElementSibling).toBe(kept);
    expect(kept.nextElementSibling).toHaveTextContent("If you work on a team, keep its name and the other people on it here.");
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    const email = screen.getByLabelText("Their email (optional)");
    expect(email).toHaveAttribute("type", "text");
    expect(email).toHaveAttribute("inputmode", "email");
    expect(screen.getByRole("group", { name: "Your team (optional)" }).querySelector("[required]")).toBeNull();
  });

  it("will not save a person with a phone but no name: it says so, opens Contact line and puts the cursor there", async () => {
    state.saved = saved({ teamMembers: [{ name: "Jordan Lee" }] });
    render(<PersonalizeForm />);
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    fireEvent.change(screen.getAllByLabelText("Their phone (optional)")[1], { target: { value: "239-555-0102" } });
    fireEvent.click(screen.getByRole("button", { name: "Writing style" }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("How the assistant writes for you");

    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    expect(toast.error).toHaveBeenCalledWith("Give each person on your team a name, or remove them.");
    await waitFor(() => expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Your contact line"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByLabelText("Their name")[1]));
    expect(called("personalize:save")).toEqual([]);
  });

  it("names each person's row, and keeps the cursor on the team when someone is removed", () => {
    state.saved = saved({ teamMembers: [{ name: "Jordan Lee" }, { name: "Riley Park" }, { name: "Casey Moore" }] });
    render(<PersonalizeForm />);
    const second = within(screen.getByRole("group", { name: "Person 2" }));
    expect(second.getByLabelText("Their name")).toHaveValue("Riley Park");

    // The next person's name, when there is one.
    fireEvent.click(screen.getByRole("button", { name: "Remove Riley Park" }));
    expect(document.activeElement).toBe(within(screen.getByRole("group", { name: "Person 2" })).getByLabelText("Their name"));
    expect(document.activeElement).toHaveValue("Casey Moore");
    // Otherwise the one before.
    fireEvent.click(screen.getByRole("button", { name: "Remove Casey Moore" }));
    expect(document.activeElement).toHaveValue("Jordan Lee");
    // Otherwise "Add a person".
    fireEvent.click(screen.getByRole("button", { name: "Remove Jordan Lee" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add a person" }));
  });

  it("stops at ten people and says why", () => {
    state.saved = saved({ teamMembers: Array.from({ length: 10 }, (_, i) => ({ name: `Person ${i + 1}` })) });
    render(<PersonalizeForm />);
    expect(screen.getByRole("button", { name: "Add a person" })).toBeDisabled();
    expect(screen.getByText("Up to 10 people.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Person 10" }));
    expect(screen.getByRole("button", { name: "Add a person" })).toBeEnabled();
    expect(screen.queryByText("Up to 10 people.")).toBeNull();
  });
});

describe("the usual city, state and property type on Personalize's Contact line", () => {
  it("shows what is kept, and the one Save sends the changes with everything else", async () => {
    state.saved = saved({ usualCity: "Cape Coral", usualState: "FL", usualPropertyType: "" });
    render(<PersonalizeForm />);
    const usual = within(screen.getByRole("group", { name: "Usual city, state and property type" }));
    expect(usual.getByText(/Add property fills these in for each new house\. A listing you bring in comes first/)).toBeInTheDocument();
    expect(usual.getByLabelText("City")).toHaveValue("Cape Coral");
    fireEvent.change(usual.getByLabelText("Property type"), { target: { value: "Condo" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    expect(called("personalize:save")[0]).toMatchObject({ usualCity: "Cape Coral", usualState: "FL", usualPropertyType: "Condo" });
  });

  it("shows empty boxes as empty: no grey text in them, examples only as a line that says so", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    const team = within(screen.getByRole("group", { name: "Your team (optional)" }));
    const usual = within(screen.getByRole("group", { name: "Usual city, state and property type" }));
    const boxes = [
      team.getByLabelText("Team name"), team.getByLabelText("Their name"), team.getByLabelText("Their phone (optional)"),
      team.getByLabelText("Their email (optional)"), usual.getByLabelText("City"), usual.getByLabelText("State"),
      usual.getByLabelText("Property type"),
    ];
    for (const box of boxes) {
      expect(box).toHaveValue("");
      expect(box).not.toHaveAttribute("placeholder");
    }
    expect(team.getByLabelText("Team name")).toHaveAccessibleDescription("For example: The Palmetto Group");
    expect(usual.getByLabelText("City")).toHaveAccessibleDescription("For example: Cape Coral");
    expect(usual.getByLabelText("State")).toHaveAccessibleDescription("For example: FL or Florida");
    expect(usual.getByLabelText("Property type")).toHaveAccessibleDescription("For example: Single family");
    // No example for a phone or email.
    expect(team.getByLabelText("Their phone (optional)")).not.toHaveAttribute("aria-describedby");
    expect(team.getByLabelText("Their email (optional)")).not.toHaveAttribute("aria-describedby");

    // Saving with them empty sends them empty, and they still look empty afterwards.
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    expect(called("personalize:save")[0]).toMatchObject({ teamName: "", usualCity: "", usualState: "", usualPropertyType: "" });
    expect(usual.getByLabelText("City")).toHaveValue("");
    expect(usual.getByLabelText("City")).not.toHaveAttribute("placeholder");
  });

  it("names the blocks further down at the top of Contact line, and each link takes the cursor to its block", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    const nav = screen.getByRole("navigation", { name: "Also on this page" });
    expect(nav).toHaveTextContent(
      "Also on this page: your team · your usual city, state and property type · your usual photo order",
    );
    // Directly under the part's intro.
    expect(screen.getByText("Printed at the bottom of your flyers and pictures, and used in your posts.").nextElementSibling).toBe(nav);
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/dashboard/personalize?show=team",
      "/dashboard/personalize?show=usual",
      "/dashboard/personalize?show=photo-order",
    ]);
    fireEvent.click(within(nav).getByRole("link", { name: "your team" }));
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Your team (optional)" }));
    fireEvent.click(within(nav).getByRole("link", { name: "your usual city, state and property type" }));
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Usual city, state and property type" }));
    fireEvent.click(within(nav).getByRole("link", { name: "your usual photo order" }));
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Usual photo order" }));
  });

  it("opens Contact line at the team when sent with show=team", () => {
    state.saved = saved();
    render(<PersonalizeForm show="team" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Your contact line");
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Your team (optional)" }));
  });

  it("opens Contact line with the cursor in City when sent from Add property", () => {
    state.saved = saved();
    render(<PersonalizeForm show="usual" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Your contact line");
    expect(document.activeElement).toBe(screen.getByLabelText("City"));
  });
});

describe("A9: leaving Personalize with unsaved changes", () => {
  // A link elsewhere in the app (the menu), marking whether the click got past the question. Like Next's Link,
  // it goes nowhere once the default is prevented.
  const menuLink = (href: string) => {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = "Menu link";
    const reached = { yes: false };
    link.addEventListener("click", (event) => {
      reached.yes = !event.defaultPrevented;
      event.preventDefault();
    });
    document.body.appendChild(link);
    return { link, reached };
  };
  const reload = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  afterEach(() => document.querySelectorAll("body > a").forEach((link) => link.remove()));

  it("with nothing changed, nothing asks", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    const { link, reached } = menuLink("/dashboard/contacts");
    fireEvent.click(link);
    expect(reached.yes).toBe(true);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(reload()).toBe(false);
  });

  it("a changed box: the browser asks on reload; a menu link asks here, Stay here keeps you, Leave without saving goes", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    expect(reload()).toBe(true);
    const { link, reached } = menuLink("/dashboard/contacts?x=1");
    fireEvent.click(link);
    expect(reached.yes).toBe(false);
    const ask = await screen.findByRole("alertdialog");
    expect(within(ask).getByText("Leave without saving your changes?")).toBeInTheDocument();
    expect(within(ask).getByText("What you changed on this page is not saved yet. To keep it, stay here and press Save.")).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(within(ask).getByRole("button", { name: "Stay here" })));
    fireEvent.click(within(ask).getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(went.to).toEqual([]);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0111");
    fireEvent.click(link);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Leave without saving" }));
    expect(went.to).toEqual(["/dashboard/contacts?x=1"]);
    // The question closes as it goes.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("a menu that closes when one of its links is clicked still closes when the question is asked", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    // The phone menu: a <details> whose panel closes it on a link click.
    const menu = document.createElement("details");
    const panel = document.createElement("div");
    panel.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest("a")) menu.open = false;
    });
    const link = document.createElement("a");
    link.href = "/dashboard/contacts";
    link.textContent = "Contacts";
    panel.appendChild(link);
    menu.appendChild(panel);
    document.body.appendChild(menu);
    menu.open = true;
    fireEvent.click(link);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(menu.open).toBe(false);
    menu.remove();
  });

  it("not asked: a click with a modifier key, another part of this page, another site, a new tab", () => {
    window.history.pushState({}, "", "/dashboard/personalize");
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    for (const [href, init, target] of [
      ["/dashboard/contacts", { ctrlKey: true }, ""],
      ["/dashboard/contacts", { metaKey: true }, ""],
      ["/dashboard/personalize?show=team", {}, ""],
      ["https://example.com/", {}, ""],
      ["/dashboard/contacts", {}, "_blank"],
    ] as const) {
      const { link, reached } = menuLink(href);
      if (target) link.target = target;
      fireEvent.click(link, init);
      expect(reached.yes).toBe(true);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    }
    window.history.pushState({}, "", "/");
  });

  it("typed back to what was saved, or saved: nothing asks", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    const phone = screen.getByLabelText("Phone");
    fireEvent.change(phone, { target: { value: "239-555-0111" } });
    fireEvent.change(phone, { target: { value: "239-555-0100" } });
    expect(reload()).toBe(false);
    fireEvent.change(phone, { target: { value: "239-555-0111" } });
    expect(reload()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    await waitFor(() => expect(reload()).toBe(false));
    const { link, reached } = menuLink("/dashboard/contacts");
    fireEvent.click(link);
    expect(reached.yes).toBe(true);
  });

  it("a team row left completely blank is not an unsaved change", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.click(screen.getByRole("button", { name: /Add a person|Add someone|Add a teammate/ }));
    expect(reload()).toBe(false);
  });
});
