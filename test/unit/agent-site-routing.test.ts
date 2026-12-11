import { describe, expect, it } from "vitest";
import { agentSiteRoute, isUnsubscribePath } from "@/lib/agent-site-routing";

const TOKEN = "AbC123_-x.k57abcdefghijklmnopqrstuvw.Zz09_-Q.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const AGAIN = "AbC123_-x.k57abcdefghijklmnopqrstuvw.j98abcdefghijklmnopqrstuvw.Zz09_-Q.mabc12.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

describe("agent sites: what the proxy does with each path", () => {
  it("serves the two unsubscribe pages as they are, with the development switch off or on", () => {
    for (const enabled of [false, true]) {
      expect(agentSiteRoute(`/unsubscribe/${TOKEN}`, enabled)).toBe("unsubscribe");
      expect(agentSiteRoute(`/unsubscribe/again/${AGAIN}`, enabled)).toBe("unsubscribe");
    }
  });

  // Nothing else became reachable while the switch is off: only these exact shapes pass.
  it.each([
    "/",
    "/search",
    "/portal",
    "/portal/unsubscribe/abc",
    "/unsubscribe",
    "/unsubscribe/",
    "/unsubscribe/again",
    "/unsubscribe/again/",
    "/unsubscribe/abc/def",
    `/unsubscribe/again/${TOKEN}`,
    `/unsubscribe/${AGAIN}`,
    `/unsubscribe/${TOKEN}/x`,
    `/unsubscribe/${TOKEN}.`,
    "/unsubscribe/again/abc/def",
    "/unsubscribe/../portal",
    "/unsubscribe/abc%2Fdef",
    "/unsubscribe/abc?x=1",
    "/unsubscribe-me/abc",
    "/xunsubscribe/abc",
    `/unsubscribe/${"a".repeat(401)}`,
    "/qr/abc",
  ])("keeps %s withheld while the switch is off", (path) => {
    expect(isUnsubscribePath(path)).toBe(false);
    expect(agentSiteRoute(path, false)).toBe("not_found");
  });

  it("serves the open house sign-in page as it is only while its own switch is on, whatever the website's switch says", () => {
    for (const website of [false, true]) expect(agentSiteRoute("/open-house/aB3dE6gH", website, true)).toBe("open_house");
    expect(agentSiteRoute("/open-house/aB3dE6gH", false, false)).toBe("not_found");
    expect(agentSiteRoute("/open-house/aB3dE6gH", false)).toBe("not_found");
  });

  it.each(["/open-house", "/open-house/", "/open-house/a/b", "/open-house/a.b", "/open-house/a%2Fb", "/open-houses/abc", "/portal/open-house/abc", "/x/open-house/abc", `/open-house/${"a".repeat(65)}`, "/"])(
    "its switch opens nothing else: %s stays withheld",
    (path) => expect(agentSiteRoute(path, false, true)).toBe("not_found"),
  );

  it("leaves the API and everything else as before", () => {
    expect(agentSiteRoute("/api/anything", false)).toBe("next");
    expect(agentSiteRoute("/api/anything", true)).toBe("next");
    expect(agentSiteRoute("/", true)).toBe("rewrite");
    expect(agentSiteRoute("/search", true)).toBe("rewrite");
    expect(agentSiteRoute("/unsubscribe", true)).toBe("rewrite");
    expect(agentSiteRoute("/portal/search", true)).toBe("next");
    expect(agentSiteRoute("/qr/abc", true)).toBe("next");
  });
});
