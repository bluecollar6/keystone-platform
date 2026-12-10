import { describe, expect, it } from "vitest";
import { SIGN_IN_MESSAGES, cleanSignIn, signInOpen, signInProblems } from "../lib/openHouseSignIn";

/** The rules of signing in online at an open house, before anything is stored. */

const form = (extra: Partial<{ name: string; email: string; phone: string }> = {}) => ({ name: "Ana Ruiz", email: "", phone: "", ...extra });

describe("what a visitor has to give", () => {
  it("a name, and an email or a phone: one of the two is enough", () => {
    expect(signInProblems(form({ email: "ana@example.test" }))).toEqual({});
    expect(signInProblems(form({ phone: "239-555-0101" }))).toEqual({});
    expect(signInProblems(form())).toEqual({ email: SIGN_IN_MESSAGES.neither });
    expect(signInProblems(form({ name: " \n ", email: "ana@example.test" }))).toEqual({ name: SIGN_IN_MESSAGES.name });
    expect(signInProblems(form({ name: "x".repeat(121), phone: "2395550101" }))).toEqual({ name: SIGN_IN_MESSAGES.nameLong });
  });

  it("each must look complete, even when the other does", () => {
    for (const email of ["ana", "ana@example", "a b@example.test", "<ana@example.test>", `${"a".repeat(250)}@example.test`]) {
      expect(signInProblems(form({ email, phone: "239-555-0101" }))).toEqual({ email: SIGN_IN_MESSAGES.email });
    }
    for (const phone of ["555-01", "1".repeat(16), "call me"]) {
      expect(signInProblems(form({ email: "ana@example.test", phone }))).toEqual({ phone: SIGN_IN_MESSAGES.phone });
    }
  });

  it("is kept as typed, on one line, never as markup", () => {
    expect(cleanSignIn({ name: "  Ana\n <b>Ruiz</b> ", email: " Ana@Example.TEST ", phone: " (239) 555-0101 " })).toEqual({
      name: "Ana b Ruiz /b", email: "ana@example.test", phone: "(239) 555-0101",
    });
    expect(cleanSignIn(form())).toEqual({ name: "Ana Ruiz" });
  });
});

describe("the day sign-ins are taken", () => {
  const at = (time: string) => signInOpen("2026-12-12", Date.parse(time));
  it("all of the open house's day in Florida, from before it starts to the morning after", () => {
    expect(at("2026-12-12T00:00:00-05:00")).toBe(true);
    expect(at("2026-12-12T13:00:00-05:00")).toBe(true);
    expect(at("2026-12-12T23:59:00-05:00")).toBe(true);
    expect(at("2026-12-13T06:59:00-05:00")).toBe(true);
  });
  it("not the days around it, nor for a day that is not a date", () => {
    expect(at("2026-12-11T04:59:00-05:00")).toBe(false);
    expect(at("2026-12-13T07:00:00-05:00")).toBe(false);
    expect(at("2026-12-19T13:00:00-05:00")).toBe(false);
    expect(signInOpen("2026-02-30", Date.parse("2026-03-02T12:00:00Z"))).toBe(false);
    expect(signInOpen("", Date.now())).toBe(false);
  });
  it("all day in Hawaii and in New Zealand too", () => {
    for (const time of ["2026-12-12T00:00:00-10:00", "2026-12-12T23:59:00-10:00", "2026-12-12T00:00:00+13:00", "2026-12-12T23:59:00+13:00"]) expect(at(time)).toBe(true);
  });
});
