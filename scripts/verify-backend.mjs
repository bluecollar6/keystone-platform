import { execFileSync } from "node:child_process";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!url) throw new Error("NEXT_PUBLIC_CONVEX_URL is missing");
const backend = await new ConvexHttpClient(url).query(makeFunctionReference("release:status"), {});
if (backend.version !== "0.2.0" || !backend.contactAddressImport || !backend.enforcedWriteRoles || !backend.verifiedPublicForms || !backend.explicitFieldClearing) {
  throw new Error("The backend does not match this frontend. Deploy the backend before releasing the frontend.");
}
process.stdout.write("Backend compatibility verified for version 0.2.0\n");

if (process.argv.includes("--production")) {
  const readiness = JSON.parse(execFileSync("pnpm", ["exec", "convex", "run", "release:readiness", "{}", "--deployment", new URL(url).hostname.split(".")[0]], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  if (readiness.missing.length || readiness.unsafeDemoFlags.length) {
    process.stderr.write(`Backend settings still required: ${readiness.missing.join(", ")}\n`);
    if (readiness.unsafeDemoFlags.length) process.stderr.write(`Disable backend demo flags: ${readiness.unsafeDemoFlags.join(", ")}\n`);
    process.exitCode = 1;
  }
}
