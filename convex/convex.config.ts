import { defineApp } from "convex/server";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";

const app = defineApp();
app.use(rateLimiter);
// The per-visitor limits (lib/publicForms visitorLimits): a copy of their own, so a daily clear of earlier days'
// counts (rateLimit.clearOldVisitorCounts) can never reach the other limits.
app.use(rateLimiter, { name: "visitorLimits" });
export default app;
