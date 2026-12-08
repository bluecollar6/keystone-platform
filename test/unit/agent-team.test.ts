import { describe, expect, it } from "vitest";
import { MAX_TEAM_PEOPLE, cleanTeamPeople } from "../../convex/lib/agentTeam";

describe("cleaning the people on an agent's team", () => {
  it("trims, caps, drops the nameless, keeps order and at most ten", () => {
    expect(cleanTeamPeople([])).toBeUndefined();
    expect(cleanTeamPeople([{ name: "  ", phone: "1" }])).toBeUndefined();
    expect(cleanTeamPeople([{ name: " B ", email: " b@x.com " }, { name: "A", phone: "" }])).toEqual([
      { name: "B", email: "b@x.com" },
      { name: "A" },
    ]);
    const long = cleanTeamPeople([{ name: "n".repeat(200), phone: "1".repeat(60), email: "e".repeat(300) }])![0];
    expect([long.name.length, long.phone!.length, long.email!.length]).toEqual([120, 40, 200]);
    const many = cleanTeamPeople(Array.from({ length: 15 }, (_, i) => ({ name: `P${i}` })))!;
    expect(many).toHaveLength(MAX_TEAM_PEOPLE);
    expect(many.at(-1)!.name).toBe("P9");
  });
});
