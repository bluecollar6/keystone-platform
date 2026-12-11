import { describe, expect, it } from "vitest";
import {
  NO_ONES_PHONE_NUMBER,
  NOT_US_NUMBER,
  NUMBER_HAS_EXTENSION,
  TEXT_DAY_MS,
  TEXTS_USED_UP,
  WHERE_UNKNOWN,
  hoursFromUtc,
  nextOpening,
  textRefusal,
  usNumber,
  whereabouts,
  type Zone,
} from "../lib/textHours";

const at = (iso: string) => Date.parse(iso);
const address = (state: string, zip = "") => ({ street: "1 Main St", city: "Town", state, zip });
const zones = (phone: string, from?: ReturnType<typeof address>) => {
  const found = whereabouts(phone, from);
  return found.ok ? [...found.zones].sort().join("") : found.why;
};
const refusal = (phone: string, now: string, from?: ReturnType<typeof address>, sentAt: number[] = []) =>
  textRefusal({ phone, address: from, sentAt }, at(now));

/** A real place for each of the times, to hold the sums against real time zone data. */
const PLACES: Record<Zone, string> = {
  E: "America/New_York", C: "America/Chicago", M: "America/Denver", Z: "America/Phoenix", P: "America/Los_Angeles", K: "America/Anchorage",
  D: "America/Adak", H: "Pacific/Honolulu", R: "America/Puerto_Rico", G: "Pacific/Guam", S: "Pacific/Pago_Pago",
};

describe("the time where someone is", () => {
  it.each(Object.entries(PLACES) as [Zone, string][])("%s agrees with %s every hour from 2026 to 2030, summer time and all", (zone, place) => {
    const real = new Intl.DateTimeFormat("en-US", { timeZone: place, hour: "numeric", hourCycle: "h23", day: "numeric" });
    const wrong = [];
    for (let now = at("2026-01-01T00:30:00Z"); now < at("2031-01-01T00:00:00Z"); now += 60 * 60 * 1000) {
      const parts = Object.fromEntries(real.formatToParts(now).map((part) => [part.type, part.value]));
      const ours = new Date(now + hoursFromUtc(zone, now) * 60 * 60 * 1000);
      if (ours.getUTCHours() !== Number(parts.hour) || ours.getUTCDate() !== Number(parts.day)) wrong.push(new Date(now).toISOString());
    }
    expect(wrong).toEqual([]);
  });

  it("comes from the area code, however the number is written", () => {
    for (const phone of ["(239) 555-0101", "+1 239-555-0101", "12395550101", "1 (239) 555.0101", "239-555-0101 cell"]) expect(zones(phone), phone).toBe("E");
    expect(zones("213-555-0101")).toBe("P");
    expect(zones("312-555-0101")).toBe("C");
    // Where the public list is wrong or leaves a second zone out.
    expect(zones("689-555-0101")).toBe("E");
    expect(zones("850-555-0101")).toBe("CE");
    expect(zones("448-555-0101")).toBe("CE");
    expect(zones("928-555-0101")).toBe("MZ");
  });

  it("counts the address too: every time either of them may mean", () => {
    expect(zones("213-555-0101", address("FL", "33904"))).toBe("EP");
    expect(zones("239-555-0101", address("florida", "33904"))).toBe("E");
    // Florida's panhandle keeps Central time; without a ZIP code it could be either.
    expect(zones("239-555-0101", address("FL", "32501"))).toBe("CE");
    // An area code that may be new, and is not listed here: the address decides.
    expect(zones("232-555-0101", address("FL", "32501-1234"))).toBe("C");
    expect(zones("232-555-0101", address("FL", "32401"))).toBe("CE");
    expect(zones("232-555-0101", address("Fl."))).toBe("CE");
    expect(zones("232-555-0101", address("New York"))).toBe("E");
    // A state nobody can place adds nothing.
    expect(zones("239-555-0101", address("Bavaria"))).toBe("E");
  });

  it("is never guessed: an area code with no place needs an address, and another country is refused even with one", () => {
    expect(zones("232-555-0101")).toBe("unknown");
    expect(zones("232-555-0101", address("Bavaria"))).toBe("unknown");
    for (const phone of ["416-555-0101", "876-555-0101", "5550101", ""]) expect(zones(phone, address("FL", "33904")), phone).toBe("not_us");
    expect(refusal("232-555-0101", "2026-12-10T17:00:00Z")).toEqual({ message: WHERE_UNKNOWN });
    expect(refusal("416-555-0101", "2026-12-10T17:00:00Z")).toEqual({ message: NOT_US_NUMBER });
  });
});

describe("the number itself", () => {
  const FLORIDA = address("FL", "33904");

  it("is exactly ten US digits, however they are written", () => {
    for (const phone of ["239-555-0101", "(239) 555-0101", "+1 (239) 555-0101", "+12395550101", "1-239-555-0101", " 239 555 0101 "]) {
      expect(usNumber(phone), phone).toEqual({ ok: true, digits: "2395550101" });
    }
  });

  it.each([
    "+44 7700 900123", "44 7700 900123", "447700900123", "011 44 7700 900123", "0044 7700 900123", "+52 55 1234 5678", "52 55 1234 5678",
    // Ten digits after another country's "+": not a US number, whatever they look like.
    "+239 555 0101", "+47 2395 5501", "+2395550101", "+1 239 555 010", "(+44) 7700 900123",
    "2395550101999", "0012395550101", "239-555-01011", "1239-555-010", "239-555-010",
    "123-555-0101", "023-555-0101", "239-155-0101", "239-055-0101", "911-555-0101", "290-555-0101", "370-555-0101", "960-555-0101",
  ])("%s is refused, also with a Florida address", (phone) => {
    expect(zones(phone)).toBe("not_us");
    expect(zones(phone, FLORIDA)).toBe("not_us");
    expect(refusal(phone, "2026-12-10T17:00:00Z", FLORIDA)).toEqual({ message: NOT_US_NUMBER });
  });

  it.each(["239-555-0101 x12", "239-555-0101 ext. 5", "1 239 555 0101 x12", "+1 239-555-0101 extension 4", "239.555.0101#12", "239-555-0101, 4"])(
    "%s has an extension, which no text can go to",
    (phone) => {
      expect(refusal(phone, "2026-12-10T17:00:00Z", FLORIDA)).toEqual({ message: NUMBER_HAS_EXTENSION });
    },
  );

  it("two numbers in one box are not read as one with an extension", () => {
    expect(zones("239-555-0101, 239-555-0102", FLORIDA)).toBe("not_us");
  });

  it.each([
    "800", "833", "844", "855", "866", "877", "888", "900", "500", "700", "710",
    "521", "522", "533", "544", "566", "577", "588", "600", "622",
  ])("a %s number is no one's own phone, whatever the address", (code) => {
    expect(refusal(`${code}-555-0101`, "2026-12-10T17:00:00Z", FLORIDA)).toEqual({ message: NO_ONES_PHONE_NUMBER });
    expect(refusal(`1-${code}-555-0101`, "2026-12-10T17:00:00Z")).toEqual({ message: NO_ONES_PHONE_NUMBER });
  });
});

describe("the hours", () => {
  it("open at 8 am sharp and shut at 8 pm sharp, in winter and in summer", () => {
    for (const [open, shut] of [["2026-12-10T13:00:00Z", "2026-12-11T01:00:00Z"], ["2026-07-10T12:00:00Z", "2026-07-11T00:00:00Z"]]) {
      expect(textRefusal({ phone: "2395550101", address: undefined, sentAt: [] }, at(open) - 1)).toMatchObject({ nextAt: at(open) });
      expect(refusal("2395550101", open)).toBeNull();
      expect(textRefusal({ phone: "2395550101", address: undefined, sentAt: [] }, at(shut) - 1)).toBeNull();
      expect(refusal("2395550101", shut)).toMatchObject({ nextAt: at(open) + TEXT_DAY_MS });
    }
  });

  it("say what time it is there, and only 'may be' when two places are possible", () => {
    expect(refusal("2395550101", "2026-12-11T02:40:00Z")?.message).toBe(
      "It is 9:40 pm where they are. Texts only go between 8 am and 8 pm their time, so this was not sent.",
    );
    // 8:30 in Fort Myers is 5:30 in Los Angeles: it waits until it is 8 in both.
    expect(refusal("213-555-0101", "2026-12-10T13:30:00Z", address("FL", "33904"))).toEqual({
      message: "It may be 5:30 am where they are. Texts only go between 8 am and 8 pm their time, so this was not sent.",
      nextAt: at("2026-12-10T16:00:00Z"),
    });
    // And stops when it is 8 pm in the first of them.
    expect(refusal("213-555-0101", "2026-12-11T01:05:00Z", address("FL", "33904"))?.message).toContain("8:05 pm");
    // Arizona and Denver keep one time in winter and two in summer.
    expect(refusal("928-555-0101", "2026-12-10T14:10:00Z")?.message).toContain("It is 7:10 am");
    expect(refusal("928-555-0101", "2026-07-10T14:10:00Z")?.message).toContain("It may be 7:10 am");
  });

  it("the next opening is right across the nights the clocks change, and any two places share one", () => {
    expect(nextOpening(["E"], at("2026-03-08T02:00:00Z"))).toBe(at("2026-03-08T12:00:00Z"));
    expect(nextOpening(["E"], at("2026-11-01T01:00:00Z"))).toBe(at("2026-11-01T13:00:00Z"));
    const every = Object.keys(PLACES) as Zone[];
    for (const one of every) {
      for (const other of every) {
        for (const now of ["2026-01-10T03:00:00Z", "2026-07-10T15:00:00Z"]) {
          const opens = nextOpening([one, other], at(now));
          for (const zone of [one, other]) {
            const hour = new Date(opens + hoursFromUtc(zone, opens) * 60 * 60 * 1000).getUTCHours();
            expect(hour >= 8 && hour < 20, `${one}${other} ${now}`).toBe(true);
          }
          expect(opens - at(now)).toBeLessThan(TEXT_DAY_MS);
        }
      }
    }
  });
});

describe("three in 24 hours", () => {
  const noon = "2026-12-10T17:00:00Z";
  const hoursAgo = (hours: number) => at(noon) - hours * 60 * 60 * 1000;

  it("the fourth waits until the first of the three is a day old", () => {
    expect(refusal("2395550101", noon, undefined, [hoursAgo(1), hoursAgo(2)])).toBeNull();
    expect(refusal("2395550101", noon, undefined, [hoursAgo(1), hoursAgo(2), hoursAgo(3)])).toEqual({
      message: TEXTS_USED_UP, nextAt: hoursAgo(3) + TEXT_DAY_MS,
    });
    expect(refusal("2395550101", noon, undefined, [hoursAgo(1), hoursAgo(2), hoursAgo(24)])).toBeNull();
  });

  it("a place that comes free at night is only used the next morning, in either order", () => {
    // The third newest went 21 hours ago: free at 3 pm, inside the hours.
    expect(refusal("2395550101", noon, undefined, [hoursAgo(1), hoursAgo(2), hoursAgo(21)])?.nextAt).toBe(at("2026-12-10T20:00:00Z"));
    // Free at 9 pm: the next morning at 8.
    expect(refusal("2395550101", noon, undefined, [hoursAgo(1), hoursAgo(2), hoursAgo(15)])?.nextAt).toBe(at("2026-12-11T13:00:00Z"));
    // Refused for the hour at 7 am, and the count is still full at 8: the time given is when both allow it.
    const early = at("2026-12-10T12:00:00Z");
    const said = textRefusal({ phone: "2395550101", address: undefined, sentAt: [early - 1, early - 2, early - 60 * 60 * 1000 * 20] }, early);
    expect(said?.message).toContain("7:00 am");
    expect(said?.nextAt).toBe(at("2026-12-10T16:00:00Z"));
  });
});
