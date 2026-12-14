// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A deal document's history cannot be edited by the app: its rows are only ever added (documents.ts, beside the change
 * they tell), read, and deleted with their whole deal (transactions.ts removeStep). No function takes one row's id, so
 * none can change or delete one. Whoever holds the Convex dashboard still can: that is not claimed here.
 */

const TABLE = "transactionDocumentEvents";
const root = join(__dirname, "..", "..");
const convex = join(root, "convex");

/** Every backend source file, tests and generated code left out. */
function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "_generated" || name === "__tests__" || name === "node_modules") continue;
    if (statSync(path).isDirectory()) found.push(...sourceFiles(path));
    else if (/\.ts$/.test(name)) found.push(path);
  }
  return found;
}
const read = (file: string) => readFileSync(join(convex, file), "utf8");
const count = (text: string, part: string) => text.split(part).length - 1;

describe("a deal document's history", () => {
  it("is named only where it is defined, written, read, and deleted with its deal", () => {
    const naming = sourceFiles(convex)
      .filter((path) => readFileSync(path, "utf8").includes(TABLE))
      .map((path) => relative(root, path))
      .sort();
    expect(naming).toEqual(["convex/documents.ts", "convex/schema.ts", "convex/transactions.ts"]);
  });

  it("is added to in one place only, and never patched, replaced or deleted row by row", () => {
    const documents = read("documents.ts");
    expect(count(documents, `.insert("${TABLE}"`)).toBe(1);
    // No function takes a row's id: nothing can name one row to change or delete.
    for (const file of ["documents.ts", "transactions.ts"]) {
      const text = read(file);
      expect(count(text, `Id<"${TABLE}">`)).toBe(0);
    }
    // The one id validator is in what a screen is shown of a row, not in any function's arguments.
    expect(count(documents, `v.id("${TABLE}")`)).toBe(1);
    expect(documents).toMatch(new RegExp(`const shownEvent = v\\.object\\(\\{\\s*_id: v\\.id\\("${TABLE}"\\)`));
  });

  it("is deleted only in removeStep, with the rest of the deal", () => {
    const deals = read("transactions.ts");
    expect(count(deals, TABLE)).toBe(1);
    const step = deals.slice(deals.indexOf("async function removeStep"));
    const end = step.indexOf("\n}\n");
    expect(step.slice(0, end)).toContain(`.query("${TABLE}")`);
  });
});
