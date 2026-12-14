import { expect, it } from "vitest";
import { SWITCHES } from "@/lib/feature-readiness";
import { AGENT_WEBSITES } from "../../convex/lib/blogWords";

/**
 * The server lets the public read blog posts only while AGENT_WEBSITES.open is true; the screens show agent websites
 * only while the agentWebsite switch is on. They are switched together, so this fails the moment one moves alone.
 */
it("the server's 'agent websites are open' and the agent website screen switch say the same", () => {
  expect(AGENT_WEBSITES.open).toBe(SWITCHES.agentWebsite);
});
