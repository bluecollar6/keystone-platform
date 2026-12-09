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
// Who is signed in: their id keys the tab draft; their email starts an empty Email box.
const clerk = vi.hoisted(() => ({ user: { id: "user_sam", primaryEmailAddress: { emailAddress: "sam@signin.test" } } as unknown }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: clerk.user }) }));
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
  clerk.user = { id: "user_sam", primaryEmailAddress: { emailAddress: "sam@signin.test" } };
  window.sessionStorage.clear();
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

describe("A2: no grey text in Personalize's boxes", () => {
  it("has none anywhere; each example is a line under its box", () => {
    state.saved = saved({ title: "", officePhone: "", officeAddress: "" });
    const { container } = render(<PersonalizeForm />);
    expect(container.querySelectorAll("input[placeholder], textarea[placeholder]")).toHaveLength(0);
    const said = (label: string) =>
      document.getElementById(screen.getByLabelText(label).getAttribute("aria-describedby") ?? "")?.textContent?.replace(/\s+/g, " ").trim();
    expect(said("Title (optional)")).toBe("For example: Broker Associate");
    expect(said("Phone")).toBe("For example: (239) 555-0100");
    expect(said("Office phone (optional)")).toBe("For example: (239) 555-0199");
    expect(said("Office address (optional)")).toBe("For example: 100 Main St, Suite 2, Cape Coral, FL 33904");
    expect(said("Website")).toBe("For example: yourname.com");
    expect(said("Small print (optional)")).toBe(
      "Printed in small type at the very bottom of each flyer. Ask your broker what is required. For example: Equal Housing Opportunity. Information deemed reliable but not guaranteed.",
    );
    expect(said("Closing line (optional)")).toBe("For example: Call me today for a private showing.");
    expect(said("Words you never use (optional)")).toBe("For example: nestled, boasts, stunning. Separate them with commas.");
    expect(said("Your hashtags (optional)")).toBe("For example: #CapeCoralRealEstate #SWFLhomes");
    // A box with no example has nothing pointing at a line.
    expect(screen.getByLabelText("Name")).not.toHaveAttribute("aria-describedby");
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
  const reloadAsks = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  // Whether the page counts something as not saved yet: the line by Save says so, and the browser asks before the
  // tab is closed or reloaded exactly then (closing the tab loses what is kept in it).
  const unsaved = () => {
    const shown = screen.queryAllByText(/^Not saved yet:/).length > 0;
    expect(reloadAsks()).toBe(shown);
    return shown;
  };
  afterEach(() => document.querySelectorAll("body > a").forEach((link) => link.remove()));

  it("with nothing changed, nothing asks", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    const { link, reached } = menuLink("/dashboard/contacts");
    fireEvent.click(link);
    expect(reached.yes).toBe(true);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(unsaved()).toBe(false);
  });

  it("a changed box: the browser asks on reload or close; a menu link asks here, Stay here keeps you, Leave goes", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    expect(unsaved()).toBe(true);
    // Shown at the top and by Save, and read out once: the one by Save is the status, the top copy is hidden from it.
    const copies = screen.getAllByText("Not saved yet: what you changed here is kept while this tab stays open. Press Save to keep it.");
    expect(copies.map((line) => line.getAttribute("role") ?? `aria-hidden=${line.getAttribute("aria-hidden")}`)).toEqual([
      "aria-hidden=true",
      "status",
    ]);
    expect(reloadAsks()).toBe(true);
    const { link, reached } = menuLink("/dashboard/contacts?x=1");
    fireEvent.click(link);
    expect(reached.yes).toBe(false);
    const ask = await screen.findByRole("alertdialog");
    expect(within(ask).getByText("Leave with changes not saved?")).toBeInTheDocument();
    expect(ask).toHaveTextContent(
      "What you changed is kept in this tab until you close it or sign out, but it is not used on anything until you press Save at the bottom of the page.",
    );
    await waitFor(() => expect(document.activeElement).toBe(within(ask).getByRole("button", { name: "Stay here" })));
    fireEvent.click(within(ask).getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(went.to).toEqual([]);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0111");
    fireEvent.click(link);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Leave" }));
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
    expect(unsaved()).toBe(false);
    fireEvent.change(phone, { target: { value: "239-555-0111" } });
    expect(unsaved()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    await waitFor(() => expect(unsaved()).toBe(false));
    const { link, reached } = menuLink("/dashboard/contacts");
    fireEvent.click(link);
    expect(reached.yes).toBe(true);
  });

  it("a part that saves by itself and lands while a Save is on its way still counts as unsaved, because that Save wrote over it", async () => {
    state.saved = saved();
    state.results = {
      "designActions:learnLook": {
        ok: true, costUsd: 0.05,
        proposal: { consistent: true, accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame", summary: "Navy and gold." },
      },
    };
    render(<PersonalizeForm show="design" />);
    const posts = Array.from({ length: 3 }, (_, at) => new File(["x"], `post-${at}.png`, { type: "image/png" }));
    fireEvent.change(screen.getByLabelText("Choose your old posts"), { target: { files: posts } });
    fireEvent.click(await screen.findByRole("button", { name: "Look at my 3 posts for about $0.15" }));
    const use = await screen.findByRole("button", { name: "Use this look" });
    // A Save on its way (its answer held back), then the look is used and lands first: it was sent first, so the
    // Save, run after it, wrote the old look back.
    let answer: (value: null) => void = () => undefined;
    state.results["personalize:save"] = new Promise((resolve) => (answer = resolve));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    fireEvent.click(use);
    await waitFor(() => expect((screen.getByRole("radio", { name: /Elegant/ }) as HTMLInputElement).checked).toBe(true));
    answer(null);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await waitFor(() => expect(unsaved()).toBe(true));
  });

  it("E-h: with no email known, the box starts with the sign-in's, said under it; that alone asks nothing, and Save sends it", async () => {
    state.saved = saved({ email: "" });
    render(<PersonalizeForm />);
    const email = screen.getByLabelText("Email");
    expect(email).toHaveValue("sam@signin.test");
    const note = "From your sign-in. Press Save to use it on everything made for you.";
    expect(document.getElementById(email.getAttribute("aria-describedby") ?? "")?.textContent).toBe(note);
    // The agent changed nothing, so leaving is not questioned.
    expect(unsaved()).toBe(false);
    const { link, reached } = menuLink("/dashboard/contacts");
    fireEvent.click(link);
    expect(reached.yes).toBe(true);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    // Anything the agent changes counts as usual, and so does an edit of the email itself.
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    expect(unsaved()).toBe(true);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0100" } });
    expect(unsaved()).toBe(false);
    fireEvent.change(email, { target: { value: "sam@signin.tes" } });
    expect(unsaved()).toBe(true);
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    fireEvent.change(email, { target: { value: "sam@signin.test" } });
    expect(unsaved()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")[0]).toMatchObject({ email: "sam@signin.test" }));
    await waitFor(() => expect(unsaved()).toBe(false));
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("E-h: an email already known is left as it is, and with no sign-in email the box stays empty", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Email")).toHaveValue("sam@example.com");
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-describedby");
    expect(unsaved()).toBe(false);
    cleanup();
    clerk.user = { id: "user_sam", primaryEmailAddress: null };
    state.saved = saved({ email: "" });
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Email")).toHaveValue("");
    expect(unsaved()).toBe(false);
  });

  it("a team row left completely blank is not an unsaved change", () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.click(screen.getByRole("button", { name: /Add a person|Add someone|Add a teammate/ }));
    expect(unsaved()).toBe(false);
  });
});

describe("E-g: unsaved changes on Personalize are kept in this tab", () => {
  const KEY = "realplatform.personalizeDraft.v1:user_sam";
  const leftOut = "Changes you had not saved were left out, because Personalize was saved elsewhere since.";
  const changeThings = () => {
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    const team = within(screen.getByRole("group", { name: "Your team (optional)" }));
    fireEvent.change(team.getByLabelText("Team name"), { target: { value: "The Gulf Group" } });
    fireEvent.click(team.getByRole("button", { name: "Add a person" }));
    fireEvent.change(team.getAllByLabelText("Their name").at(-1)!, { target: { value: "Casey Moore" } });
  };

  it("come back after leaving (a link, Back or a reload), still not saved, until Save", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    changeThings();
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("Casey Moore"));
    cleanup();

    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0111");
    const team = within(screen.getByRole("group", { name: "Your team (optional)" }));
    expect(team.getByLabelText("Team name")).toHaveValue("The Gulf Group");
    expect(team.getAllByLabelText("Their name").map((box) => (box as HTMLInputElement).value)).toEqual(["Casey Moore"]);
    // At the top, where someone coming back lands, and by Save.
    expect(screen.getAllByText(/^Not saved yet:/)).toHaveLength(2);
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")[0]).toMatchObject({
      phone: "239-555-0111", teamName: "The Gulf Group", teamMembers: [{ name: "Casey Moore", phone: "", email: "" }],
    }));
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toBeNull());
    expect(screen.queryAllByText(/^Not saved yet:/)).toHaveLength(0);
  });

  /**
   * M1: something saved here first (`first`, then Save), then the phone changed and the page left; the page comes back
   * with what the server gives back for that save (`after`, as it stores it). Returns whether the phone came back.
   */
  async function saveHereThenReturn(first: () => void, after: Record<string, unknown>, before: Record<string, unknown> = {}) {
    state.saved = saved(before);
    render(<PersonalizeForm show="contact" />);
    first();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    await waitFor(() => expect(screen.queryAllByText(/^Not saved yet:/)).toHaveLength(0));
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("239-555-0111"));
    cleanup();
    state.saved = saved({ ...before, ...after });
    render(<PersonalizeForm show="contact" />);
    return (screen.getByLabelText("Phone") as HTMLInputElement).value === "239-555-0111";
  }

  it("M1: Save's own tidying is not a save elsewhere: a trailing space, duplicate avoid words, a team row with spaces", async () => {
    const box = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(await saveHereThenReturn(() => box("Name", "Sam Agent "), {})).toBe(true);
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
    cleanup();
    state.calls = [];
    window.sessionStorage.clear();

    expect(
      await saveHereThenReturn(() => box("Words you never use (optional)", "nestled, nestled , boasts"), { avoidWords: ["nestled", "boasts"] }),
    ).toBe(true);
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
    cleanup();
    state.calls = [];
    window.sessionStorage.clear();

    const addPerson = () => {
      const team = within(screen.getByRole("group", { name: "Your team (optional)" }));
      fireEvent.click(team.getByRole("button", { name: "Add a person" }));
      fireEvent.change(team.getAllByLabelText("Their name").at(-1)!, { target: { value: " Casey Moore " } });
      fireEvent.change(team.getByLabelText("Team name"), { target: { value: " The Gulf Group " } });
    };
    expect(await saveHereThenReturn(addPerson, { teamName: "The Gulf Group", teamMembers: [{ name: "Casey Moore" }] })).toBe(true);
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
  });

  it("M1: a detail cleared and saved here comes back filled from elsewhere, and is still the same save", async () => {
    const clear = () => fireEvent.change(screen.getByLabelText("Brokerage"), { target: { value: "" } });
    // The server shows the workspace's name when none is saved.
    expect(await saveHereThenReturn(clear, { brokerageName: "Test Org" })).toBe(true);
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
  });

  it("M1: capital-letter colours from a part that saves by itself are the same save once stored", async () => {
    state.saved = saved();
    state.results = {
      "designActions:learnLook": {
        ok: true, costUsd: 0.05,
        proposal: { consistent: true, accentColor: "#1F3A5F", secondColor: "#C9A24B", fontStyle: "elegant", postLayout: "frame", summary: "Navy and gold." },
      },
    };
    render(<PersonalizeForm show="design" />);
    const posts = Array.from({ length: 3 }, (_, at) => new File(["x"], `post-${at}.png`, { type: "image/png" }));
    fireEvent.change(screen.getByLabelText("Choose your old posts"), { target: { files: posts } });
    fireEvent.click(await screen.findByRole("button", { name: "Look at my 3 posts for about $0.15" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use this look" }));
    await waitFor(() => expect((screen.getByRole("radio", { name: /Elegant/ }) as HTMLInputElement).checked).toBe(true));
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("239-555-0111"));
    cleanup();
    state.saved = saved({ accentColor: "#1f3a5f", secondColor: "#c9a24b", fontStyle: "elegant", postLayout: "frame", colorsChosen: true });
    render(<PersonalizeForm show="design" />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0111");
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
  });

  it("M1: a real save elsewhere still leaves the changes out: another field, or one of the filled details that was not empty", async () => {
    expect(await saveHereThenReturn(() => undefined, { hashtags: "#Elsewhere" })).toBe(false);
    expect(screen.getAllByText(leftOut)).toHaveLength(2);
    cleanup();
    state.calls = [];
    window.sessionStorage.clear();
    expect(await saveHereThenReturn(() => undefined, { name: "Sam Elsewhere" })).toBe(false);
    expect(screen.getAllByText(leftOut)).toHaveLength(2);
  });

  it("M1b: only what was changed in the draft comes back; details saved in another tab while empty here stay", async () => {
    state.saved = saved({ phone: "", licenseNumber: "" });
    render(<PersonalizeForm show="contact" />);
    fireEvent.change(screen.getByLabelText("Title (optional)"), { target: { value: "Broker" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("Broker"));
    cleanup();
    // Another tab saved the phone and licence meanwhile.
    state.saved = saved({ phone: "239-555-0199", licenseNumber: "SL777" });
    render(<PersonalizeForm show="contact" />);
    expect(screen.getByLabelText("Title (optional)")).toHaveValue("Broker");
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0199");
    expect(screen.getByLabelText("Licence number")).toHaveValue("SL777");
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save").at(-1)).toMatchObject({ title: "Broker", phone: "239-555-0199", licenseNumber: "SL777" }));
  });

  it("M1b: one of the filled details that the draft itself changed from empty comes back", async () => {
    state.saved = saved({ phone: "" });
    render(<PersonalizeForm show="contact" />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("239-555-0111"));
    cleanup();
    render(<PersonalizeForm show="contact" />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0111");
    expect(screen.getAllByText(/^Not saved yet:/)).toHaveLength(2);
  });

  it("M1b, E-h: the sign-in email offered here is not put back over an email saved in another tab since", async () => {
    state.saved = saved({ email: "" });
    render(<PersonalizeForm show="contact" />);
    expect(screen.getByLabelText("Email")).toHaveValue("sam@signin.test");
    fireEvent.change(screen.getByLabelText("Title (optional)"), { target: { value: "Broker" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("Broker"));
    cleanup();
    state.saved = saved({ email: "sam@other.test" });
    render(<PersonalizeForm show="contact" />);
    expect(screen.getByLabelText("Title (optional)")).toHaveValue("Broker");
    expect(screen.getByLabelText("Email")).toHaveValue("sam@other.test");
  });

  it("M1 nit: changes kept before a photo group was added still come back, the order made whole", async () => {
    const order = ["kitchen", "front", "entry", "living", "dining", "primary", "bedrooms", "extras", "outside", "air"];
    state.saved = saved({ photoOrder: order });
    render(<PersonalizeForm show="contact" />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toContain("239-555-0111"));
    cleanup();
    // As kept by a page that did not know the last group yet.
    const draft = JSON.parse(window.sessionStorage.getItem(KEY)!);
    const loaded = JSON.parse(draft.loaded);
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ ...draft, photoOrder: order.slice(0, -1), loaded: JSON.stringify({ ...loaded, photoOrder: order.slice(0, -1) }) }),
    );
    render(<PersonalizeForm show="contact" />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0111");
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save").at(-1)).toMatchObject({ phone: "239-555-0111", photoOrder: order }));
  });

  it("typed back to what is saved: nothing is kept", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).not.toBeNull());
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0100" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toBeNull());
  });

  it("saved elsewhere since: the kept changes are left out, and a line says so", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    changeThings();
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).not.toBeNull());
    cleanup();

    state.saved = saved({ brokerageName: "Saved In Another Tab Realty" });
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0100");
    expect(screen.getByLabelText("Brokerage")).toHaveValue("Saved In Another Tab Realty");
    expect(screen.getAllByText(leftOut)).toHaveLength(2);
    expect(screen.queryAllByText(/^Not saved yet:/)).toHaveLength(0);
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toBeNull());
    // Gone once the agent changes something, and not back after they save.
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0133" } });
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save")).toHaveLength(1));
    await waitFor(() => expect(screen.queryAllByText(/^Not saved yet:/)).toHaveLength(0));
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
  });

  it("kept for this person only, and anything that does not read right is ignored", async () => {
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).not.toBeNull());
    cleanup();

    clerk.user = { id: "user_other", primaryEmailAddress: null };
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0100");
    cleanup();

    clerk.user = { id: "user_sam", primaryEmailAddress: null };
    window.sessionStorage.setItem(KEY, "{not json");
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0100");
    expect(screen.queryAllByText(leftOut)).toHaveLength(0);
    cleanup();

    // A box of choices given something it does not offer keeps what is saved; the rest still comes back.
    state.saved = saved();
    render(<PersonalizeForm />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).not.toBeNull());
    const draft = JSON.parse(window.sessionStorage.getItem(KEY)!);
    cleanup();
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...draft, form: { ...draft.form, phone: "239-555-0122", fontStyle: "comic" } }));
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Phone")).toHaveValue("239-555-0122");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(called("personalize:save").at(-1)).toMatchObject({ phone: "239-555-0122", fontStyle: "clean" }));
  });

  it("E-h: the sign-in email offered in an empty box is not kept on its own", async () => {
    state.saved = saved({ email: "" });
    render(<PersonalizeForm />);
    expect(screen.getByLabelText("Email")).toHaveValue("sam@signin.test");
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0111" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).not.toBeNull());
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "239-555-0100" } });
    await waitFor(() => expect(window.sessionStorage.getItem(KEY)).toBeNull());
  });
});
