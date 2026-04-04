import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Process drip campaign enrollments daily at 9am UTC
crons.daily(
  "process-drip-enrollments",
  { hourUTC: 9, minuteUTC: 0 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).dripProcessorActions.processDueEnrollments
);

// Behavioral scoring: evaluate thresholds every 15 minutes
crons.interval(
  "evaluate-behavioral-thresholds",
  { minutes: 15 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).scoring.processRecentActivity
);

// TODO: Daily property alerts cron (Phase 5D)
// crons.daily(
//   "daily-property-alerts",
//   { hourUTC: 13, minuteUTC: 0 }, // 9am ET
//   (internal as any).alertEmails.sendDailyAlerts
// );

// TODO: Friday open house digest (Phase 5D)
// crons.weekly(
//   "friday-open-house-digest",
//   { dayOfWeek: "friday", hourUTC: 13, minuteUTC: 0 },
//   (internal as any).alertEmails.sendOpenHouseDigest
// );

export default crons;
