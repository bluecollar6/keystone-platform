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
