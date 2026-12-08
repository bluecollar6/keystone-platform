// The agent's own team as kept in Personalize: its name and the other people
// on it. Called agentTeam because "team" elsewhere means workspace seats.
// No Convex imports, so the browser can use these too.

export const MAX_TEAM_PEOPLE = 10;

/** The same caps as the contact line. */
export const TEAM_MAX = { teamName: 120, name: 120, phone: 40, email: 200 } as const;

export type TeamPerson = { name: string; phone?: string; email?: string };

const clean = (value: string | undefined, max: number) => {
  const text = value?.trim().slice(0, max);
  return text ? text : undefined;
};

/**
 * Trim and cap each person's details, drop anyone with no name, keep the order
 * and at most MAX_TEAM_PEOPLE. Undefined when nobody is left.
 */
export function cleanTeamPeople(people: TeamPerson[]): TeamPerson[] | undefined {
  const kept: TeamPerson[] = [];
  for (const person of people) {
    if (kept.length >= MAX_TEAM_PEOPLE) break;
    const name = clean(person.name, TEAM_MAX.name);
    if (!name) continue;
    const phone = clean(person.phone, TEAM_MAX.phone);
    const email = clean(person.email, TEAM_MAX.email);
    kept.push({ name, ...(phone ? { phone } : {}), ...(email ? { email } : {}) });
  }
  return kept.length ? kept : undefined;
}
