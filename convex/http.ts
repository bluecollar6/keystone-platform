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

// Type definitions for webhook events
type WebhookEvent = {
  type: string;
  data: Record<string, any>;
};

export default http;
