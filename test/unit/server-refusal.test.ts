import { ConvexError, type Value } from "convex/values";
import { describe, expect, it } from "vitest";
import { serverRefusal } from "@/lib/server-message";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/**
 * For screens whose other failures (a copy the browser refuses, a file not made) have their own sentence: only what
 * the server said is passed on, as before; anything else gives the screen's sentence.
 */
describe("serverRefusal", () => {
  it.each(REFUSAL_SHAPES)("$shape", ({ error, shown }) => {
    expect(serverRefusal(error(ROLE_WORDS), "Could not save")).toBe(shown === "words" ? ROLE_WORDS : "Could not save");
  });

  it("a failure of the browser's own gives the screen's sentence, not its message", () => {
    for (const error of [new Error("no"), new TypeError("Failed to fetch"), "nope", undefined, null]) {
      expect(serverRefusal(error, "Could not save")).toBe("Could not save");
    }
  });

  it("a ConvexError with no words for a person gives the screen's sentence", () => {
    // As a live backend hands one over: the message is only the wrapping, what was thrown is in `data`.
    const arrived = (data: Value) => Object.assign(new ConvexError<Value>(data), { message: "[CONVEX M(x)] [Request ID: 1] Server Error" });
    for (const data of [{ code: "x" }, "", " ", 7]) expect(serverRefusal(arrived(data), "Could not save")).toBe("Could not save");
    expect(serverRefusal(arrived({ code: "x", message: "Said this." }), "Could not save")).toBe("Said this.");
  });
});
