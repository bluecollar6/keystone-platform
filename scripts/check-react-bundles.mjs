import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { gzipSync } from "node:zlib";

// A reproducible build-artifact measurement, not a browser transfer/LCP measurement.
const routes = [
  "(dashboard)/dashboard/contacts/[id]",
  "(dashboard)/dashboard/contacts",
  "(dashboard)/dashboard/contacts/import",
  "(dashboard)/dashboard/templates/[id]",
];
const measurements = {};
for (const route of routes) {
  const context = {};
  vm.runInNewContext(fs.readFileSync(`.next/server/app/${route}/page_client-reference-manifest.js`, "utf8"), context);
  const manifest = Object.values(context.__RSC_MANIFEST)[0];
  const modulePath = path.resolve(`src/app/${route}/page.tsx`);
  const entry = manifest.clientModules[modulePath];
  if (!entry) throw new Error(`Client entry missing for ${route}`);
  const files = [...new Set(entry.chunks.filter((chunk) => chunk.endsWith(".js")))];
  let bytes = 0;
  let gzipBytes = 0;
  for (const file of files) {
    const content = fs.readFileSync(path.join(".next", decodeURIComponent(file)));
    bytes += content.length;
    gzipBytes += gzipSync(content).length;
  }
  measurements[route] = { chunks: files.length, bytes, gzipBytes };
}
process.stdout.write(JSON.stringify(measurements, null, 2) + "\n");
