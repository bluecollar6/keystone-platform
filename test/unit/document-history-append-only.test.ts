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
/** A file cut at each top-level function or constant: what each one does, apart. */
const pieces = (text: string) => text.split(/\n(?=(?:export )?(?:async )?(?:function|const) )/).map((piece) => piece.trimStart());

describe("a deal document's history", () => {
  it("is named only where it is defined, written, read, and deleted with its deal", () => {
    const naming = sourceFiles(convex)
      .filter((path) => readFileSync(path, "utf8").includes(TABLE))
      .map((path) => relative(root, path))
      .sort();
    expect(naming).toEqual(["convex/documents.ts", "convex/schema.ts", "convex/seedTestData.ts", "convex/transactions.ts"]);
  });

  it("is named by the demo data only in the list of tables its Clear data empties, whole workspaces at a time", () => {
    const seed = read("seedTestData.ts");
    expect(count(seed, TABLE)).toBe(1);
    const start = seed.indexOf("const SEEDED_TABLES = [");
    const list = seed.slice(start, seed.indexOf("] as const;", start));
    expect(start).toBeGreaterThanOrEqual(0);
    expect(list).toContain(`"${TABLE}",`);
    for (const never of [`.insert("${TABLE}"`, `Id<"${TABLE}">`, `normalizeId("${TABLE}"`]) expect(seed).not.toContain(never);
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

  it("lines found by a query are never patched, replaced or deleted, but in removeStep", () => {
    // Every top-level function or constant of each file that reads lines of the history.
    for (const file of ["documents.ts", "transactions.ts"]) {
      const reading = pieces(read(file)).filter((piece) => piece.includes(`.query("${TABLE}")`));
      expect(reading.length).toBeGreaterThan(0);
      for (const piece of reading) {
        const changes = piece.match(/\.(patch|replace|delete)\(/g) ?? [];
        if (piece.startsWith("async function removeStep")) {
          // Its deletes are of the deal's own rows, these lines among them, and the deal last.
          expect(piece).toContain("for (const line of documentLines) await ctx.db.delete(line._id);");
        } else {
          expect({ file, piece: piece.slice(0, 60), changes }).toEqual({ file, piece: piece.slice(0, 60), changes: [] });
        }
      }
    }
    // Nor is a line's id made from words anywhere.
    expect(sourceFiles(convex).some((path) => readFileSync(path, "utf8").includes(`normalizeId("${TABLE}"`))).toBe(false);
  });

  it("an uploaded file's line is written once the file is kept, outside what deletes the file when keeping it fails", () => {
    const documents = read("documents.ts");
    const addFile = documents.slice(documents.indexOf("export const addFile"), documents.indexOf("export const noteUpload"));
    const caught = addFile.indexOf("} catch (error)");
    expect(caught).toBeGreaterThan(0);
    expect(addFile.indexOf('"added_file"')).toBeGreaterThan(caught);
  });

  it("is deleted only in removeStep, with the rest of the deal", () => {
    const deals = read("transactions.ts");
    expect(count(deals, TABLE)).toBe(1);
    const step = deals.slice(deals.indexOf("async function removeStep"));
    const end = step.indexOf("\n}\n");
    expect(step.slice(0, end)).toContain(`.query("${TABLE}")`);
  });
});
