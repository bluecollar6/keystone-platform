import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Webhook } from "svix";

const http = httpRouter();

http.route({
  path: "/clerk-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      console.error("CLERK_WEBHOOK_SECRET is not set");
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
      event = wh.verify(body, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      }) as WebhookEvent;
    } catch (err) {
      console.error("Webhook signature verification failed:", err);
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

      case "organizationMembership.created":
        await ctx.runMutation(
          internal.clerkWebhooks.handleMembershipCreated,
          {
            clerkOrgId: event.data.organization.id,
            clerkUserId: event.data.public_user_data.user_id,
            role: event.data.role,
          }
        );
        break;

      case "organizationMembership.deleted":
        await ctx.runMutation(
          internal.clerkWebhooks.handleMembershipDeleted,
          {
            clerkOrgId: event.data.organization.id,
            clerkUserId: event.data.public_user_data.user_id,
          }
        );
        break;

      default:
        console.log(`Unhandled webhook event: ${event.type}`);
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
      console.error("RESEND_WEBHOOK_SECRET is not set");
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
      event = wh.verify(body, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      }) as WebhookEvent;
    } catch (err) {
      console.error("Resend webhook signature verification failed:", err);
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
      await ctx.runMutation(internal.communications.updateStatus, {
        externalId: event.data.email_id,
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
      console.error("TWILIO_AUTH_TOKEN is not set");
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

    // TODO: Verify signature using twilio.validateRequest
    // For now, process the webhook (signature verification requires the full URL)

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
      console.error("STRIPE_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return new Response("Missing Stripe signature", { status: 400 });
    }

    const body = await request.text();

    // Verify webhook using Stripe SDK
    let event: any;
    try {
      const Stripe = (await import("stripe")).default;
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch (err) {
      console.error("Stripe webhook signature verification failed:", err);
      return new Response("Invalid signature", { status: 401 });
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const orgId = session.metadata?.organizationId;
        if (orgId) {
          // Determine tier from the price
          const tier = session.metadata?.tier ?? "solo";
          await ctx.runMutation(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (internal as any).stripe.handleCheckoutCompleted,
            {
              organizationId: orgId,
              stripeCustomerId: session.customer,
              stripeSubscriptionId: session.subscription,
              tier,
            }
          );
        }
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object;
        await ctx.runMutation(
          (internal as any).stripe.handleInvoicePaid,
          { stripeCustomerId: invoice.customer }
        );
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        await ctx.runMutation(
          (internal as any).stripe.handlePaymentFailed,
          { stripeCustomerId: invoice.customer }
        );
        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object;
        await ctx.runMutation(
          (internal as any).stripe.handleSubscriptionUpdated,
          {
            stripeSubscriptionId: subscription.id,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
          }
        );
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        await ctx.runMutation(
          (internal as any).stripe.handleSubscriptionDeleted,
          { stripeSubscriptionId: subscription.id }
        );
        break;
      }

      default:
        console.log(`Unhandled Stripe event: ${event.type}`);
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── QR Code Scan Handler ───────────────────────────────────────────
http.route({
  path: "/qr/:code",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/");
    const code = pathParts[pathParts.length - 1];

    if (!code) {
      return new Response("Invalid QR code", { status: 400 });
    }

    // Rate limit: 30/min per IP (simple in-memory check)
    // TODO: Use a proper rate limiter backed by Convex for production
    const ip =
      request.headers.get("x-forwarded-for") ??
      request.headers.get("x-real-ip") ??
      "unknown";
    const rateLimitKey = `qr:${ip}`;
    if (rateLimitStore.isRateLimited(rateLimitKey, 30, 60_000)) {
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

// ─── Open House QR Scan Handler ─────────────────────────────────────
http.route({
  path: "/qr/oh/:code",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/");
    const code = pathParts[pathParts.length - 1];

    if (!code) {
      return new Response("Invalid QR code", { status: 400 });
    }

    const ip =
      request.headers.get("x-forwarded-for") ??
      request.headers.get("x-real-ip") ??
      "unknown";
    const rateLimitKey = `qr:${ip}`;
    if (rateLimitStore.isRateLimited(rateLimitKey, 30, 60_000)) {
      return new Response("Rate limit exceeded", { status: 429 });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const qr = await ctx.runMutation((internal as any).qrcodes.getByCode, {
      code,
    });

    if (!qr) {
      return new Response("QR code not found", { status: 404 });
    }

    // Redirect to open house registration form
    return new Response(null, {
      status: 302,
      headers: { Location: qr.destinationUrl },
    });
  }),
});

// ─── New Construction QR Scan Handler ───────────────────────────────
http.route({
  path: "/qr/nc/:code",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/");
    const code = pathParts[pathParts.length - 1];

    if (!code) {
      return new Response("Invalid QR code", { status: 400 });
    }

    const ip =
      request.headers.get("x-forwarded-for") ??
      request.headers.get("x-real-ip") ??
      "unknown";
    const rateLimitKey = `qr:${ip}`;
    if (rateLimitStore.isRateLimited(rateLimitKey, 30, 60_000)) {
      return new Response("Rate limit exceeded", { status: 429 });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const qr = await ctx.runMutation((internal as any).qrcodes.getByCode, {
      code,
    });

    if (!qr) {
      return new Response("QR code not found", { status: 404 });
    }

    return new Response(null, {
      status: 302,
      headers: { Location: qr.destinationUrl },
    });
  }),
});

// ─── Simple in-memory rate limiter ──────────────────────────────────
const rateLimitStore = {
  entries: new Map<string, number[]>(),

  isRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const timestamps = this.entries.get(key) ?? [];
    const valid = timestamps.filter((t) => now - t < windowMs);
    valid.push(now);
    this.entries.set(key, valid);
    return valid.length > maxRequests;
  },
};

// Type definitions for webhook events
type WebhookEvent = {
  type: string;
  data: Record<string, any>;
};

export default http;
