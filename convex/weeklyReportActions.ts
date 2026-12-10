"use node";

import { v } from "convex/values";
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { sendWithRetry } from "./lib/resendSend";
import { logger } from "./lib/logger";
import { countInPages, reportCount } from "./lib/reportCounts";
import { escapeHtml } from "./lib/mergeFields";
import { PLATFORM_DOMAIN } from "./lib/platformDomain";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type ReportOrg = { _id: Id<"organizations">; name: string; subdomain: string };

/** Every workspace that gets a report, read a page of workspaces at a time. */
async function eligibleOrgs(ctx: ActionCtx): Promise<ReportOrg[]> {
  const orgs: ReportOrg[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: { orgs: ReportOrg[]; continueCursor: string; isDone: boolean } = await ctx.runQuery(
      internal.weeklyReport.eligibleOrgsPage,
      { cursor },
    );
    orgs.push(...page.orgs);
    if (page.isDone) return orgs;
    cursor = page.continueCursor;
  }
}

/**
 * The past 7 days for one workspace, each figure from its own query (and the
 * counts a page at a time), so no single read limit can stop the report.
 */
async function collectWeeklyStats(ctx: ActionCtx, organizationId: Id<"organizations">): Promise<WeeklyStats> {
  const now = Date.now();
  const since = now - WEEK_MS;
  const fresh = await countInPages((page) => ctx.runQuery(internal.weeklyReport.newContactsPage, { organizationId, since, ...page }));
  const messages = await countInPages((page) => ctx.runQuery(internal.weeklyReport.messagesPage, { organizationId, since, ...page }));
  const scans: { count: number; more: boolean } = await ctx.runQuery(internal.weeklyReport.qrScans, { organizationId, since });
  return {
    newContacts: fresh.counts.newContacts ?? 0,
    newContactsMore: fresh.more,
    hotLeads: await ctx.runQuery(internal.weeklyReport.hotLeads, { organizationId }),
    upcomingDeadlines: await ctx.runQuery(internal.weeklyReport.upcomingDeadlines, { organizationId, now }),
    qrScans: scans.count,
    qrScansMore: scans.more,
    emailsSent: messages.counts.emailsSent ?? 0,
    smsSent: messages.counts.smsSent ?? 0,
    messagesMore: messages.more,
  };
}

/** The report's figures for one workspace (what the Monday email shows). */
export const getWeeklyStats = internalAction({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args): Promise<WeeklyStats> => collectWeeklyStats(ctx, args.organizationId),
});

/**
 * Weekly intelligence report — sends a summary email to each active org.
 * Runs Monday 8am UTC via cron.
 *
 * Skips orgs with fewer than 10 contacts (zero-data guard).
 */
export const sendWeeklyReports = internalAction({
  args: {},
  handler: async (ctx) => {
    // Get all orgs eligible for weekly reports
    const orgs = await eligibleOrgs(ctx);

    let sent = 0;
    let notSent = 0;
    let skipped = 0;

    for (const org of orgs) {
      try {
        // Aggregate stats for the past 7 days
        const stats = await collectWeeklyStats(ctx, org._id);

        // Skip orgs with nothing to report
        if (
          stats.newContacts === 0 &&
          stats.hotLeads.length === 0 &&
          stats.upcomingDeadlines.length === 0 &&
          stats.qrScans === 0
        ) {
          skipped++;
          continue;
        }

        // Build the email HTML
        const html = buildWeeklyReportHtml(org.name, stats);

        // Get the owner's email
        const ownerEmail = await ctx.runQuery(
          internal.weeklyReport.getOwnerEmail,
          { organizationId: org._id }
        );

        if (!ownerEmail) {
          skipped++;
          continue;
        }

        // Build from address
        const from = `${org.name} <${org.subdomain}@mail.${PLATFORM_DOMAIN}>`;

        // Send via Resend
        const { Resend } = await import("resend");
        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
          logger.error("RESEND_API_KEY not set, skipping weekly reports");
          return { sent, notSent, skipped };
        }
        const resend = new Resend(apiKey);

        // Resend reports a refused email in `result.error` instead of
        // throwing; a refused report is not counted as sent.
        // One key per org and week, so a retry after a dropped connection
        // does not send the report twice.
        const week = Math.floor(Date.now() / WEEK_MS);
        const result = await sendWithRetry(`weekly-report-${org._id}-week-${week}`, (requestOptions) =>
          resend.emails.send(
            {
              from,
              to: [ownerEmail],
              subject: `Your Weekly Intelligence Report — ${org.name}`,
              html,
            },
            requestOptions
          )
        );
        if (result.error) {
          logger.error(
            `Weekly report for org ${org._id} was not sent: ${result.error.message}`
          );
          notSent++;
          continue;
        }

        sent++;
      } catch (error) {
        logger.error(
          `Failed to send weekly report for org ${org._id}: ${error instanceof Error ? error.message : String(error)}`
        );
        notSent++;
      }
    }

    logger.info(
      `Weekly reports: ${sent} sent, ${notSent} not sent, ${skipped} skipped out of ${orgs.length} eligible orgs`
    );
    return { sent, notSent, skipped };
  },
});

export interface WeeklyStats {
  newContacts: number;
  newContactsMore: boolean;
  hotLeads: Array<{ name: string; score: number }>;
  upcomingDeadlines: Array<{
    propertyAddress: string;
    closingDate: number;
  }>;
  qrScans: number;
  qrScansMore: boolean;
  emailsSent: number;
  smsSent: number;
  messagesMore: boolean;
}

/**
 * The report email. Everything that came from a person (a contact's name, an
 * address, the workspace's name) is escaped: a visitor's name is typed on the
 * public website, and must never become markup in the owner's inbox.
 */
export function buildWeeklyReportHtml(orgName: string, stats: WeeklyStats): string {
  const workspace = escapeHtml(orgName);
  const hotLeadsHtml =
    stats.hotLeads.length > 0
      ? stats.hotLeads
          .map(
            (lead) =>
              `<tr><td style="padding:8px 12px;border-bottom:1px solid #eee">${escapeHtml(lead.name)}</td><td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right;font-weight:bold">${lead.score}</td></tr>`
          )
          .join("")
      : "";

  const deadlinesHtml =
    stats.upcomingDeadlines.length > 0
      ? stats.upcomingDeadlines
          .map(
            (d) =>
              `<tr><td style="padding:8px 12px;border-bottom:1px solid #eee">${escapeHtml(d.propertyAddress)}</td><td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right">${new Date(d.closingDate).toLocaleDateString()}</td></tr>`
          )
          .join("")
      : "";

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f5f5">
<div style="max-width:600px;margin:0 auto;padding:24px">
  <div style="background:#1a1a2e;color:white;padding:32px;border-radius:12px 12px 0 0;text-align:center">
    <h1 style="margin:0;font-size:24px;font-weight:700">Weekly Intelligence Report</h1>
    <p style="margin:8px 0 0;opacity:0.8;font-size:14px">${workspace} — Week of ${new Date().toLocaleDateString()}</p>
  </div>

  <div style="background:white;padding:24px;border-radius:0 0 12px 12px">
    <!-- Summary Stats -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px">
      <tr>
        <td style="text-align:center;padding:16px;background:#f8f9fa;border-radius:8px">
          <div style="font-size:32px;font-weight:700;color:#1a1a2e">${reportCount(stats.newContacts, stats.newContactsMore)}</div>
          <div style="font-size:12px;color:#666;text-transform:uppercase;letter-spacing:0.5px">New Contacts</div>
        </td>
        <td width="12"></td>
        <td style="text-align:center;padding:16px;background:#f8f9fa;border-radius:8px">
          <div style="font-size:32px;font-weight:700;color:#1a1a2e">${reportCount(stats.qrScans, stats.qrScansMore)}</div>
          <div style="font-size:12px;color:#666;text-transform:uppercase;letter-spacing:0.5px">QR Scans</div>
        </td>
        <td width="12"></td>
        <td style="text-align:center;padding:16px;background:#f8f9fa;border-radius:8px">
          <div style="font-size:32px;font-weight:700;color:#1a1a2e">${reportCount(stats.emailsSent, stats.messagesMore)}</div>
          <div style="font-size:12px;color:#666;text-transform:uppercase;letter-spacing:0.5px">Emails Sent</div>
          <div style="font-size:11px;color:#999;margin-top:4px">Includes each newsletter copy.</div>
        </td>
      </tr>
    </table>

    ${
      hotLeadsHtml
        ? `<h2 style="font-size:16px;margin:24px 0 12px;color:#1a1a2e">Hot Leads (Score &gt; 70)</h2>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee;border-radius:8px;overflow:hidden">
      <tr style="background:#f8f9fa"><th style="padding:8px 12px;text-align:left;font-size:12px;text-transform:uppercase;color:#666">Contact</th><th style="padding:8px 12px;text-align:right;font-size:12px;text-transform:uppercase;color:#666">Score</th></tr>
      ${hotLeadsHtml}
    </table>`
        : ""
    }

    ${
      deadlinesHtml
        ? `<h2 style="font-size:16px;margin:24px 0 12px;color:#1a1a2e">Upcoming Closing Deadlines</h2>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee;border-radius:8px;overflow:hidden">
      <tr style="background:#f8f9fa"><th style="padding:8px 12px;text-align:left;font-size:12px;text-transform:uppercase;color:#666">Property</th><th style="padding:8px 12px;text-align:right;font-size:12px;text-transform:uppercase;color:#666">Closing Date</th></tr>
      ${deadlinesHtml}
    </table>`
        : ""
    }

    <div style="margin-top:32px;text-align:center">
      <a href="https://app.${PLATFORM_DOMAIN}/dashboard" style="display:inline-block;background:#1a1a2e;color:white;padding:12px 32px;border-radius:24px;text-decoration:none;font-weight:600;font-size:14px">View Dashboard</a>
    </div>
  </div>

  <p style="text-align:center;font-size:12px;color:#999;margin-top:16px">
    You're receiving this because you're the owner of ${workspace} on RealPlatform.
  </p>
</div>
</body>
</html>`;
}
