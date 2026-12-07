import { describe, expect, it } from "vitest";
import { postChecks, reelChecks } from "@/lib/post-check";

const failing = (checks: { ok: boolean; label: string }[]) => checks.filter((check) => !check.ok).map((check) => check.label);

describe("the check before a post goes out", () => {
  it("a post to engage ends on a question and does not push for a call", () => {
    const good = "A south-facing pool on a wide canal.\n\nWhich room would you pick?";
    expect(failing(postChecks("facebook", "engage", good, { priceShown: true }))).toEqual([]);
    expect(failing(postChecks("facebook", "engage", "A pool home.\n\nCall me today, or message me, or book a showing.", { priceShown: true }))).toEqual([
      "Ends with a question people can answer", "Does not push for a call",
    ]);
  });

  it("a post to prompt has one ask, at the end", () => {
    expect(failing(postChecks("facebook", "prompt", "Open house Saturday.\n\nCome by from 1 to 4 pm.", { priceShown: true }))).toEqual([]);
    expect(failing(postChecks("facebook", "prompt", "A canal home.\n\nIt has a pool.", { priceShown: true }))).toEqual(["Asks for one thing"]);
    expect(failing(postChecks("facebook", "prompt", "A canal home.\n\nMessage me. Want to see it?", { priceShown: true }))).toEqual(["The ask comes once, at the end"]);
  });

  it("a post to inform gives the price, beds and baths, and how to reach the agent", () => {
    const facts = "Asking $389,000. Three bedrooms, two baths.\n\nMessage me for details.";
    expect(failing(postChecks("facebook", "inform", facts, { priceShown: true }))).toEqual([]);
    expect(failing(postChecks("facebook", "inform", "A lovely home.\n\nOn a canal.", { priceShown: true }))).toEqual([
      "Says the price", "Gives the bedrooms and bathrooms", "Ends with how to reach you",
    ]);
    expect(failing(postChecks("facebook", "inform", "Asking $389,000. 3 bedrooms, 2 baths.\n\nContact Sam Agent.", { priceShown: true }))).toEqual([]);
    // With the price switched off, its absence is not a fault.
    expect(failing(postChecks("facebook", "inform", "Three bedrooms, two baths.\n\nMessage me.", { priceShown: false }))).toEqual([]);
  });

  it("checks each platform's own format", () => {
    const caption = "Canal-front pool home. Which room would you pick?\n\n#CapeCoral #PoolHome #JustListed";
    expect(failing(postChecks("instagram", "engage", caption, { priceShown: true }))).toEqual([]);
    const long = `${"A very long opening line that keeps going. ".repeat(4)}\nSee samagent.com for more?\n\n#One`;
    expect(failing(postChecks("instagram", "engage", long, { priceShown: true }))).toEqual([
      "The first line fits before “more”", "Has 3 to 10 hashtags", "No web link",
    ]);
    expect(failing(postChecks("facebook", "engage", "One line? #a #b #c", { priceShown: true }))).toEqual(["Few or no hashtags", "Broken into short paragraphs"]);
    expect(failing(postChecks("short", "engage", `${"x".repeat(241)}?`, { priceShown: true }))).toEqual(["240 characters or fewer"]);
  });
});

describe("the check before a reel is made", () => {
  const shots = [
    { id: "s01", number: 1, room: "Front of house", inside: false, weak: false },
    { id: "s02", number: 2, room: "Kitchen", inside: true, weak: false },
    { id: "s03", number: 3, room: "Kitchen", inside: true, weak: false },
    { id: "s04", number: 4, room: "Guest bath", inside: true, weak: true },
    { id: "s05", number: 5, room: "Lanai", inside: false, weak: false },
    { id: "s06", number: 6, room: "Living room", inside: true, weak: false },
  ];

  it("says nothing until there are two shots", () => {
    expect(reelChecks(shots, ["s01"], 5, "deep-house")).toEqual([]);
  });

  it("passes a reel that opens on the first shot, is mostly rooms, and has music", () => {
    expect(failing(reelChecks(shots, ["s01", "s02", "s06", "s05"], 5, "deep-house"))).toEqual([]);
  });

  it("names what to fix: the opening, the count, the balance, a room twice, a weak room, no sound", () => {
    expect(failing(reelChecks(shots, ["s05", "s04", "s03", "s02"], 9, ""))).toEqual([
      "Opens on the film’s first shot", "About 9 shots", "One shot of each room", "No room that rarely helps", "Has sound",
    ]);
    expect(failing(reelChecks(shots, ["s01", "s05"], 3, "deep-house"))).toEqual(["Mostly inside the home"]);
    const weak = reelChecks(shots, ["s01", "s04"], 2, "deep-house").find((check) => check.label === "No room that rarely helps");
    expect(weak?.fix).toContain("Shot 4 is guest bath");
  });

  it("does not judge rooms when the video maker could not name them", () => {
    const bare = shots.map((shot) => ({ ...shot, room: "" }));
    expect(reelChecks(bare, ["s01", "s02"], 2, "deep-house").map((check) => check.label)).toEqual([
      "Opens on the film’s first shot", "About 2 shots", "Has music",
    ]);
  });
});
