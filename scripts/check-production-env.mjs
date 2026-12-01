// Run in the release environment. Report names only, never secret values.
const required = ["NEXT_PUBLIC_CONVEX_URL", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_TURNSTILE_SITE_KEY"];
const missing = required.filter((key) => !process.env[key]?.trim());
const demo = ["ENABLE_DEMO_TOOLS", "STRIPE_BYPASS_MODE", "NEXT_PUBLIC_STRIPE_BYPASS_MODE"].filter((key) => process.env[key] === "true");
const insecure = ["NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_CONVEX_URL", "CONVEX_SITE_URL"].filter((key) => process.env[key] && !process.env[key].startsWith("https://"));
if (missing.length || demo.length || insecure.length) {
  if (missing.length) process.stderr.write(`Missing production settings: ${missing.join(", ")}\n`);
  if (demo.length) process.stderr.write(`Disable demo settings: ${demo.join(", ")}\n`);
  if (insecure.length) process.stderr.write(`Production URLs must use HTTPS: ${insecure.join(", ")}\n`);
  process.exitCode = 1;
} else process.stdout.write("Production configuration is complete. Verify the matching backend settings before deployment.\n");
