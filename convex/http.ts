import { tierForPrice } from "./lib/billingCatalog";
import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { callerIp } from "./lib/callerIp";
import { documentDisposition, documentFileProblem } from "./lib/deals";
import { SIMILAR_LISTINGS_MAX } from "./listings";
import {
  CONTACT_LIMIT_MESSAGE,
  OPEN_HOUSE_LIMIT_MESSAGE,
  OPEN_HOUSE_UNAVAILABLE_MESSAGE,
  PUBLIC_TOO_LARGE_MESSAGE,
  PUBLIC_TRY_AGAIN_MESSAGE,
  SEARCH_LIMIT_MESSAGE,
  SEARCH_NOT_RUN_MESSAGE,
  SITE_NOT_SET_UP_MESSAGE,
  publicRefusal,
} from "./lib/publicForms";
import { Webhook } from "svix";
import { logger } from "./lib/logger";

const http = httpRouter();

http.route({
  path: "/clerk-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error("CLERK_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    // Verify webhook signature
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      return new Response("Missing svix headers", { status: 400 });
    }

    const body = await request.text();

    let event: WebhookEvent;
    try {
      const wh = new Webhook(webhookSecret);
      wh.verify(body, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      });
      event = JSON.parse(body) as WebhookEvent;
    } catch (err) {
      logger.error("Webhook signature verification failed", { err: String(err) });
      return new Response("Invalid signature", { status: 401 });
    }

    // Route to the appropriate handler
    switch (event.type) {
      case "organization.created":
        await ctx.runMutation(internal.clerkWebhooks.handleOrganizationCreated, {
          clerkOrgId: event.data.id,
          name: event.data.name,
          createdBy: event.data.created_by,
          slug: event.data.slug ?? event.data.id,
        });
        break;

      case "user.created":
        await ctx.runMutation(internal.clerkWebhooks.handleUserCreated, {
          clerkUserId: event.data.id,
          email: event.data.email_addresses?.[0]?.email_address ?? "",
          name: `${event.data.first_name ?? ""} ${event.data.last_name ?? ""}`.trim(),
          phone: event.data.phone_numbers?.[0]?.phone_number,
          imageUrl: event.data.image_url,
        });
        break;

      case "user.updated":
        await ctx.runMutation(internal.clerkWebhooks.handleUserUpdated, {
          clerkUserId: event.data.id,
          email: event.data.email_addresses?.find((one: { id: string }) => one.id === event.data.primary_email_address_id)?.email_address,
          name: `${event.data.first_name ?? ""} ${event.data.last_name ?? ""}`.trim() || undefined,
          imageUrl: event.data.image_url,
        });
        break;

      case "organizationMembership.updated":
      case "organizationMembership.created":
        await ctx.runMutation(
          internal.clerkWebhooks.handleMembershipCreated,
          {
            timestamp: event.timestamp,
            clerkOrgId: event.data.organization.id,
            clerkUserId: event.data.public_user_data.user_id,
            role: event.data.role,
            // What they sign in with: their email, unless the sign-in service is set up for phones or usernames.
            email: event.data.public_user_data.identifier?.includes("@") ? event.data.public_user_data.identifier : undefined,
            name: `${event.data.public_user_data.first_name ?? ""} ${event.data.public_user_data.last_name ?? ""}`.trim() || undefined,
            imageUrl: event.data.public_user_data.image_url,
          }
        );
        break;

      case "organizationMembership.deleted":
        await ctx.runMutation(
          internal.clerkWebhooks.handleMembershipDeleted,
          {
            timestamp: event.timestamp,
            clerkOrgId: event.data.organization.id,
            clerkUserId: event.data.public_user_data.user_id,
          }
        );
        break;

      default:
        logger.info(`Unhandled webhook event: ${event.type}`);
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── Resend Webhook ──────────────────────────────────────────────────
http.route({
  path: "/resend-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error("RESEND_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    // Verify Resend webhook signature (svix-based, same as Clerk)
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      return new Response("Missing svix headers", { status: 400 });
    }

    const body = await request.text();

    let event: WebhookEvent;
    try {
      const wh = new Webhook(webhookSecret);
      wh.verify(body, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      });
      event = JSON.parse(body) as WebhookEvent;
    } catch (err) {
      logger.error("Resend webhook signature verification failed", { err: String(err) });
      return new Response("Invalid signature", { status: 401 });
    }

    // Map Resend event types to our status values
    const statusMap: Record<string, string> = {
      "email.delivered": "delivered",
      "email.opened": "opened",
      "email.clicked": "clicked",
      "email.bounced": "bounced",
      "email.complained": "complained",
    };

    const status = statusMap[event.type];
    if (status && event.data?.email_id) {
      // A bounce's kind only classifies it (permanent or not); the message is still found by its id.
      const bounce = status === "bounced" ? (event.data as { bounce?: { type?: unknown; subType?: unknown } }).bounce : undefined;
      const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 60) : undefined);
      // The contact tag a newsletter copy was sent with: only cross-checked against our own record.
      const tags = (event.data as { tags?: unknown }).tags;
      const tagContact = tags && typeof tags === "object" ? text((tags as Record<string, unknown>).contact) : undefined;
      await ctx.runMutation(internal.communications.updateStatus, {
        externalId: event.data.email_id,
        // Verified above: a retry of the same event carries the same id and is applied once.
        eventId: svixId,
        bounceType: text(bounce?.type),
        bounceSubType: text(bounce?.subType),
        tagContact,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        status: status as any,
      });
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── Twilio Webhook (Inbound SMS) ────────────────────────────────────
http.route({
  path: "/twilio-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) {
      logger.error("TWILIO_AUTH_TOKEN is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    // Verify Twilio signature
    const signature = request.headers.get("x-twilio-signature");
    if (!signature) {
      return new Response("Missing Twilio signature", { status: 400 });
    }

    // Parse form body
    const bodyText = await request.text();
    const params = Object.fromEntries(new URLSearchParams(bodyText));

    // Verify Twilio signature using Web Crypto API
    // Twilio signs against the public-facing webhook URL, not the internal Convex URL.
    const siteUrl = process.env.CONVEX_SITE_URL;
    const url = siteUrl ? `${siteUrl}/twilio-webhook` : request.url;
    let dataStr = url;
    const sortedKeys = Object.keys(params).sort();
    for (const key of sortedKeys) {
      dataStr += key + params[key];
    }
    const encoder = new TextEncoder();
    const keyData = encoder.encode(authToken);
    const msgData = encoder.encode(dataStr);
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"]
    );
    const sig = await globalThis.crypto.subtle.sign("HMAC", cryptoKey, msgData);
    const expectedSignature = btoa(
      String.fromCharCode(...new Uint8Array(sig))
    );

    if (signature !== expectedSignature) {
      logger.error("Twilio webhook signature mismatch");
      return new Response("Invalid signature", { status: 401 });
    }

    if (params.Body && params.From && params.To) {
      await ctx.runMutation(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (internal as any).sms.handleInboundSMS,
        {
          from: params.From,
          to: params.To,
          body: params.Body,
          twilioSid: params.MessageSid ?? "",
        }
      );
    }

    // Respond with empty TwiML to acknowledge
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
      {
        status: 200,
        headers: { "Content-Type": "text/xml" },
      }
    );
  }),
});

// ─── Stripe Webhook ──────────────────────────────────────────────────
http.route({
  path: "/stripe-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error("STRIPE_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return new Response("Missing Stripe signature", { status: 400 });
    }

    const body = await request.text();

    // Verify Stripe webhook signature using Web Crypto API
    // Stripe signature header format: t=timestamp,v1=signature
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let event: any;
    try {
      const parts = signature.split(",");
      const timestampPart = parts.find((p) => p.startsWith("t="));
      const signatures = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
      if (!timestampPart || signatures.length === 0) {
        throw new Error("Invalid signature header format");
      }
      const timestamp = timestampPart.slice(2);
      if (!/^\d+$/.test(timestamp)) throw new Error("Invalid timestamp");

      // Stripe signs: "timestamp.body"
      const signedPayload = `${timestamp}.${body}`;
      const encoder = new TextEncoder();
      // Stripe webhook secrets start with "whsec_", the key is the full secret
      const keyData = encoder.encode(webhookSecret);
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        "raw",
        keyData,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
      const sig = await globalThis.crypto.subtle.sign(
        "HMAC",
        cryptoKey,
        encoder.encode(signedPayload)
      );
      const computedSig = Array.from(new Uint8Array(sig))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      if (!signatures.includes(computedSig)) {
        throw new Error("Signature mismatch");
      }

      // Verify timestamp is within tolerance (5 minutes)
      const now = Math.floor(Date.now() / 1000);
      if (Math.abs(now - parseInt(timestamp)) > 300) {
        throw new Error("Timestamp outside tolerance");
      }

      event = JSON.parse(body);
    } catch (err) {
      logger.error("Stripe webhook signature verification failed", { err: String(err) });
      return new Response("Invalid signature", { status: 401 });
    }

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        const orgId = session.metadata?.organizationId;
        if (orgId) {
          // Determine tier from the price
          const tier = session.metadata?.tier;
          if (!["solo", "team", "brokerage"].includes(tier)) return new Response("Unknown subscription plan", { status: 400 });
          await ctx.runMutation(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (internal as any).stripe.handleCheckoutCompleted,
            {
              eventId: event.id,
              organizationId: orgId,
              stripeCustomerId: session.customer,
              stripeSubscriptionId: session.subscription,
              paymentConfirmed: session.payment_status === "paid" || session.payment_status === "no_payment_required",
              tier,
            }
          );
        }
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handleInvoicePaid,
          { stripeCustomerId: invoice.customer, eventId: event.id }
        );
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handlePaymentFailed,
          { stripeCustomerId: invoice.customer, eventId: event.id }
        );
        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handleSubscriptionUpdated,
          {
            eventId: event.id,
            stripeSubscriptionId: subscription.id,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            tier: (subscription.items?.data ?? []).map((item: { price: { id: string } }) => tierForPrice(item.price.id)).find(Boolean),
          }
        );
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handleSubscriptionDeleted,
          { stripeSubscriptionId: subscription.id, eventId: event.id }
        );
        break;
      }

      default:
        logger.info(`Unhandled Stripe event: ${event.type}`);
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── Unsubscribe link: one-click (RFC 8058) ─────────────────────────
// Every marketing email's List-Unsubscribe header points here. A mail service posts
// "List-Unsubscribe=One-Click" (as a form, either encoding) and the person is unsubscribed at once;
// there is no redirect on POST. A valid link is never refused (mail services post from shared
// addresses); only requests whose link fails verification are limited per IP. GET changes nothing:
// it only sends a person who opened the link to the page with the button.


async function refuseBadLink(ctx: ActionCtx, request: Request) {
  const allowed = await ctx.runMutation(internal.unsubscribe.limitBadLink, { ip: callerIp(request) });
  return new Response(allowed ? "This unsubscribe link is not valid." : "Too many requests", { status: allowed ? 400 : 429 });
}

http.route({
  path: "/unsubscribe/one-click",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const token = new URL(request.url).searchParams.get("t") ?? "";
    let field: FormDataEntryValue | null = null;
    try {
      field = (await request.formData()).get("List-Unsubscribe");
    } catch {
      field = null;
    }
    if (field !== "One-Click") return new Response("Expected List-Unsubscribe=One-Click", { status: 400 });
    const result = await ctx.runMutation(internal.unsubscribe.oneClickStop, { token });
    if (result === "invalid") return await refuseBadLink(ctx, request);
    // A link for an address no longer on file changes nothing, and says so.
    return new Response(result === "moved" ? "This link is for an address that is no longer on file. Nothing was changed." : "Unsubscribed.", {
      status: 200,
    });
  }),
});

http.route({
  path: "/unsubscribe/one-click",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const token = new URL(request.url).searchParams.get("t") ?? "";
    const page = await ctx.runQuery(internal.unsubscribe.pageUrlFor, { token });
    if (!page) return await refuseBadLink(ctx, request);
    return new Response(null, { status: 303, headers: { Location: page } });
  }),
});

// ─── A file uploaded to a deal ──────────────────────────────────────
// For the app's own page address (src/app/(dashboard)/dashboard/transactions/files), which sends the person's token and
// the document's id and nothing else. No CORS headers: no other website can read an answer.
http.route({
  path: "/deal-file",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const plain = (status: number, words: string) => new Response(words, { status, headers: { "Cache-Control": "private, no-store" } });
    // A token that cannot be read is nobody's.
    const identity = await ctx.auth.getUserIdentity().catch(() => null);
    if (!identity) return plain(401, "Not signed in");
    const found = await ctx.runMutation(internal.documents.fileToOpen, { id: new URL(request.url).searchParams.get("id") ?? "" });
    if (found.is === "limited") return plain(429, "Too many files");
    const file = found.is === "file" ? await ctx.storage.get(found.storageId) : null;
    if (found.is !== "file" || !file) return plain(404, "Not found");
    const known = documentFileProblem(found.type, file.size) === null;
    return new Response(file, {
      headers: {
        "Content-Type": known ? found.type : "application/octet-stream",
        "Content-Disposition": documentDisposition(found.name, known ? found.type : ""),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }),
});

// ─── QR Code Scan Handler ───────────────────────────────────────────
http.route({
  pathPrefix: "/qr/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/");
    const code = pathParts[pathParts.length - 1];

    if (!code) {
      return new Response("Invalid QR code", { status: 400 });
    }

    // Keyed on one address (callerIp: the last x-forwarded-for entry), never the whole header, which a
    // caller can change on every request to dodge the 30-a-minute limit (CLAUDE.md rule 5).
    const allowed = await ctx.runMutation(internal.rateLimit.checkQrScan, {
      key: `qr:${callerIp(request)}`,
    });
    if (!allowed) {
      return new Response("Rate limit exceeded", { status: 429 });
    }

    // Look up and increment scan count
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const qr = await ctx.runMutation((internal as any).qrcodes.getByCode, {
      code,
    });

    if (!qr) {
      return new Response("QR code not found", { status: 404 });
    }

    // Redirect to destination
    return new Response(null, {
      status: 302,
      headers: { Location: qr.destinationUrl },
    });
  }),
});

type WebhookEvent = {
  timestamp: number;
  type: string;
  // Provider webhook payloads are validated by the signed provider envelope.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
};

// ─── Public forms and portal search: per-IP limits (CLAUDE.md rule 5) ──
// The agent's site calls these instead of the Convex functions, which are internal, so no caller can go around
// the limits. Each POST counts its per-IP limit first (keys always include the workspace, so one site's traffic
// never uses up another's), then a filled hidden field is answered as a success with nothing written, then the
// internal action checks the bot check (Turnstile), the details, and its own per-workspace and per-email limits.
// Agent sites (custom domains included) call cross-origin: no cookies, JSON only.

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

/** Public request bodies larger than this are refused before anything else is done. */
const PUBLIC_BODY_MAX_BYTES = 64 * 1024;
const TOO_LARGE = Symbol("too large");

/** The body as text, or TOO_LARGE: by the declared length, and while reading when no length was declared. */
async function limitedText(request: Request): Promise<string | typeof TOO_LARGE> {
  if (Number(request.headers.get("content-length") ?? 0) > PUBLIC_BODY_MAX_BYTES) return TOO_LARGE;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > PUBLIC_BODY_MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return TOO_LARGE;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** The request's JSON object; null when it is not one; TOO_LARGE past the size limit. */
async function jsonBody(request: Request): Promise<Record<string, unknown> | null | typeof TOO_LARGE> {
  const raw = await limitedText(request);
  if (raw === TOO_LARGE) return TOO_LARGE;
  try {
    const body: unknown = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const tooLarge = () => answer(413, { ok: false, message: PUBLIC_TOO_LARGE_MESSAGE });

const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const yes = (value: unknown) => (typeof value === "boolean" ? value : undefined);
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** A search filter list: absent, or at most 20 strings of at most 100 characters; otherwise "bad". */
function filterList(value: unknown): string[] | undefined | "bad" {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.length > 20) return "bad";
  return value.every((item) => typeof item === "string" && item.length <= 100) ? (value as string[]) : "bad";
}

/** A whole number in [min, max], the fallback when absent, or "bad". */
function wholeNumber(value: unknown, min: number, max: number, fallback: number): number | "bad" {
  if (value === undefined || value === null) return fallback;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max ? value : "bad";
}

const limited = (ctx: ActionCtx, name: "openHouseIp" | "openHouseIpAllCodes" | "contactIp" | "searchIp", key: string) =>
  ctx.runMutation(internal.rateLimit.checkPublicLimit, { name, key });

for (const path of ["/public/open-house", "/public/contact", "/public/search", "/public/similar"]) {
  http.route({ path, method: "OPTIONS", handler: httpAction(async () => new Response(null, { status: 204, headers: CORS_HEADERS })) });
}

http.route({
  path: "/public/open-house",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await jsonBody(request);
    if (body === TOO_LARGE) return tooLarge();
    const code = text(body?.code)?.slice(0, 200);
    if (!body || !code) return answer(400, { ok: false, message: OPEN_HOUSE_UNAVAILABLE_MESSAGE });
    // The workspace and the open house come from the link's code, never from the page.
    const organizationId = await ctx.runQuery(internal.openHouseSignIn.workspaceOf, { code });
    if (!organizationId) return answer(404, { ok: false, message: OPEN_HOUSE_UNAVAILABLE_MESSAGE });
    const ip = callerIp(request);
    const here = await limited(ctx, "openHouseIp", `${organizationId}:${code}:${ip}`);
    if (!here || !(await limited(ctx, "openHouseIpAllCodes", `${organizationId}:${ip}`))) {
      return answer(429, { ok: false, message: OPEN_HOUSE_LIMIT_MESSAGE });
    }
    if (text(body.honeypot)) return answer(200, { ok: true });
    try {
      const result = await ctx.runAction(internal.openHouseSignIn.signIn, {
        code,
        name: text(body.name) ?? "",
        email: text(body.email) ?? "",
        phone: text(body.phone) ?? "",
        timeline: text(body.buyingTimeline),
        preApproved: yes(body.preApproved),
        emailTick: yes(body.marketingConsent),
        smsTick: yes(body.smsConsent),
        pageUrl: text(body.pageUrl),
        userAgent: text(body.userAgent),
        formKey: text(body.formKey),
        formPress: count(body.formPress),
        challengeToken: text(body.challengeToken),
      });
      return answer(result.ok ? 200 : 400, result);
    } catch (error) {
      return answer(400, { ok: false, message: publicRefusal(error) });
    }
  }),
});

http.route({
  path: "/public/contact",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await jsonBody(request);
    if (body === TOO_LARGE) return tooLarge();
    const organizationId = body ? await ctx.runQuery(internal.portalData.publicOrganization, { organizationId: text(body.organizationId) ?? "" }) : null;
    if (!body || !organizationId) return answer(404, { ok: false, message: SITE_NOT_SET_UP_MESSAGE });
    if (!(await limited(ctx, "contactIp", `${organizationId}:${callerIp(request)}`))) {
      return answer(429, { ok: false, message: CONTACT_LIMIT_MESSAGE });
    }
    if (text(body.honeypot)) return answer(200, { ok: true });
    try {
      await ctx.runAction(internal.portalData.submitContactForm, {
        organizationId,
        name: text(body.name) ?? "",
        email: text(body.email) ?? "",
        phone: text(body.phone),
        message: text(body.message),
        smsConsent: yes(body.smsConsent),
        pageUrl: text(body.pageUrl),
        userAgent: text(body.userAgent),
        challengeToken: text(body.challengeToken),
      });
      return answer(200, { ok: true });
    } catch (error) {
      return answer(400, { ok: false, message: publicRefusal(error) });
    }
  }),
});

/**
 * The workspace a portal search or similar-listings call is for (the one named, else a signed-in portal
 * client's, from the Authorization header), counted under the search limit. "none": neither, so nothing is
 * shown and nothing is counted, as before. A Response: refused at the limit.
 */
async function searchWorkspace(ctx: ActionCtx, request: Request, body: Record<string, unknown>) {
  const organizationId = await ctx.runQuery(internal.listings.portalSearchOrganization, { organizationId: text(body.organizationId) });
  if (!organizationId) return "none" as const;
  if (!(await limited(ctx, "searchIp", `${organizationId}:${callerIp(request)}`))) {
    return answer(429, { ok: false, message: SEARCH_LIMIT_MESSAGE });
  }
  return organizationId;
}

http.route({
  path: "/public/search",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const read = await jsonBody(request);
    if (read === TOO_LARGE) return tooLarge();
    const body = read ?? {};
    const pageSize = wholeNumber(body.pageSize, 1, 50, 20);
    const page = wholeNumber(body.page, 0, 10_000, 0);
    const propertyTypes = filterList(body.propertyTypes);
    const communities = filterList(body.communities);
    const zips = filterList(body.zips);
    if ([pageSize, page, propertyTypes, communities, zips].includes("bad")) {
      return answer(400, { ok: false, message: SEARCH_NOT_RUN_MESSAGE });
    }
    try {
      const organizationId = await searchWorkspace(ctx, request, body);
      if (organizationId === "none") return answer(200, { ok: true, results: { listings: [], total: 0, page: 0, pageSize: 20 } });
      if (organizationId instanceof Response) return organizationId;
      const results = await ctx.runQuery(internal.listings.portalSearch, {
        organizationId,
        minPrice: count(body.minPrice),
        maxPrice: count(body.maxPrice),
        minBeds: count(body.minBeds),
        minBaths: count(body.minBaths),
        minSqft: count(body.minSqft),
        maxSqft: count(body.maxSqft),
        propertyTypes: propertyTypes as string[] | undefined,
        communities: communities as string[] | undefined,
        zips: zips as string[] | undefined,
        keywords: text(body.keywords)?.slice(0, 200),
        isNewConstruction: yes(body.isNewConstruction),
        sort: text(body.sort)?.slice(0, 50),
        page: page as number,
        pageSize: pageSize as number,
      });
      return answer(200, { ok: true, results });
    } catch {
      // Nothing of the server's own error reaches a visitor.
      return answer(500, { ok: false, message: PUBLIC_TRY_AGAIN_MESSAGE });
    }
  }),
});

/** Similar listings for the listing page, counted under the same per-IP search limit. */
http.route({
  path: "/public/similar",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const read = await jsonBody(request);
    if (read === TOO_LARGE) return tooLarge();
    const body = read ?? {};
    const id = text(body.id)?.slice(0, 100);
    const limit = wholeNumber(body.limit, 1, SIMILAR_LISTINGS_MAX, 4);
    if (!id || limit === "bad") return answer(400, { ok: false, message: SEARCH_NOT_RUN_MESSAGE });
    try {
      const organizationId = await searchWorkspace(ctx, request, body);
      if (organizationId === "none") return answer(200, { ok: true, results: [] });
      if (organizationId instanceof Response) return organizationId;
      const results = await ctx.runQuery(internal.listings.getSimilar, { organizationId, id, limit });
      return answer(200, { ok: true, results });
    } catch {
      return answer(500, { ok: false, message: PUBLIC_TRY_AGAIN_MESSAGE });
    }
  }),
});

export default http;
