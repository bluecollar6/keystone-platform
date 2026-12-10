import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { SEND_HOUR_UTC } from "./lib/campaignText";

const crons = cronJobs();

// Process drip campaign enrollments once a day at 14:00 UTC: 9am Eastern in winter, 10am in summer, so emails
// never reach clients in the small hours (the campaign screens say "in the morning (Eastern time)").
crons.daily(
  "process-drip-enrollments",
  { hourUTC: SEND_HOUR_UTC, minuteUTC: 0 },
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

// Daily: check for new listing alerts matching saved searches
crons.daily(
  "new-listing-alerts",
  { hourUTC: 13, minuteUTC: 0 }, // 9am ET
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).alertEngineActions.processNewListingAlerts
);

// Weekly: Friday digest summarizing the week's activity per org
crons.weekly(
  "friday-weekly-digest",
  { dayOfWeek: "friday", hourUTC: 17, minuteUTC: 0 }, // 1pm ET / 5pm UTC
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).alertEngineActions.sendWeeklyDigest
);

// Process scheduled newsletters every 5 minutes
crons.interval(
  "process-scheduled-newsletters",
  { minutes: 5 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).newsletterActions.processScheduledNewsletters
);

// Process scheduled social posts every minute
crons.interval(
  "process-social-posts",
  { minutes: 1 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).socialActions.processScheduledPosts
);

// Email sync: sync Gmail/Outlook accounts every 15 minutes
crons.interval(
  "email-sync",
  { minutes: 15 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).emailSyncActions.processEmailSync
);

// Quarterly re-verification of contacts (run on 1st of each month)
crons.monthly(
  "quarterly-reverify",
  { day: 1, hourUTC: 6, minuteUTC: 0 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).verificationActions.reVerifyStale
);

// Trial expiration: check daily for expired trials
crons.daily(
  "check-trial-expirations",
  { hourUTC: 0, minuteUTC: 0 }, // Midnight UTC
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).trialManager.checkExpiredTrials
);

// Weekly intelligence report: Monday 8am UTC
crons.weekly(
  "weekly-intelligence-report",
  { dayOfWeek: "monday", hourUTC: 8, minuteUTC: 0 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).weeklyReportActions.sendWeeklyReports
);

// Daily: delete webhook receipts (Stripe, Resend) older than any provider retries an event
crons.daily(
  "prune-webhook-receipts",
  { hourUTC: 3, minuteUTC: 30 },
  internal.webhookReceipts.prune
);

// Every 10 minutes: resume a background text scan (a STOP or a reply being matched) that has stalled
crons.interval(
  "resume-stuck-text-scans",
  { minutes: 10 },
  internal.sms.resumeStuckTextScans,
  {}
);

// Every 10 minutes: resume a tag rename or removal that stalled part way through the contacts
crons.interval(
  "resume-stalled-tag-changes",
  { minutes: 10 },
  internal.tags.resumeStalledTagChanges,
  {}
);

// Daily: delete text scans that failed more than 30 days ago (they hold a phone number and a message)
crons.interval(
  "prune-failed-text-scans",
  { hours: 24 },
  internal.sms.pruneFailedTextScans,
  {}
);

export default crons;
