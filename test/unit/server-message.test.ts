import { ConvexError, type Value } from "convex/values";
import { expect, it } from "vitest";
import { serverMessage } from "@/lib/server-message";

it("shows the plain refusal from a wrapped server error, and the fallback when there is none", () => {
  const wrapped = new Error(
    "[CONVEX M(templates:create)] [Request ID: 1a2b] Server Error\nUncaught Error: This uses {{propertyAddress}}, which cannot be filled in.\n    at handler (../convex/templates.ts:120:5)",
  );
  expect(serverMessage(wrapped, "Could not save")).toBe("This uses {{propertyAddress}}, which cannot be filled in.");
  expect(serverMessage(new Error("[CONVEX M(templates:create)] [Request ID: 1a2b] Server Error"), "Could not save")).toBe("Could not save");
  expect(serverMessage(new Error("Template not found"), "Could not save")).toBe("Template not found");
  expect(serverMessage("nope", "Could not save")).toBe("nope");
  expect(serverMessage(undefined, "Could not save")).toBe("Could not save");
});

/** As the Convex client hands one over: its message wrapped, what was thrown in `data`. */
function arrived(data: Value) {
  const error = new ConvexError<Value>(data);
  error.message = `[CONVEX M(templates:create)] [Request ID: 1a2b] Server Error\nUncaught ConvexError: ${JSON.stringify(data)}\n    at handler (../convex/templates.ts:120:5)`;
  return error;
}

it("a ConvexError says its own words, as text or under message, without the wrapping", () => {
  expect(serverMessage(arrived("This template is used in a campaign."), "Could not save")).toBe("This template is used in a campaign.");
  expect(serverMessage(arrived({ code: "used", message: " It is used in a campaign. " }), "Could not save")).toBe("It is used in a campaign.");
});

it("a ConvexError with no words for a person gives the fallback, as it always did", () => {
  const rateLimited = { kind: "RateLimited", name: "imports", retryAfter: 1200 }; // what the rate limiter throws when asked to
  for (const data of [rateLimited, "", "  ", { message: 5 }, { message: " " }, null, 7, ["a"]]) {
    expect(serverMessage(arrived(data), "Could not save")).toBe("Could not save");
  }
});
