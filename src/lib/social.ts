/**
 * Social Media Integration
 *
 * Meta Graph API (Facebook Page, Instagram Business) and LinkedIn API stubs.
 * Currently uses mock implementations. Replace with real API calls when
 * OAuth tokens are configured.
 */

import { logger } from "@/lib/logger";

export interface SocialPostPayload {
  content: string;
  imageUrls?: string[];
  linkUrl?: string;
}

export interface SocialPostResult {
  success: boolean;
  postId?: string;
  postUrl?: string;
  error?: string;
}

export interface SocialAccount {
  platform: "facebook" | "instagram" | "linkedin";
  accountName: string;
  accountId: string;
  accessToken: string;
}

// ─── Character Limits ────────────────────────────────────────────────

export const PLATFORM_LIMITS = {
  facebook: { maxChars: 63206, name: "Facebook" },
  instagram: { maxChars: 2200, name: "Instagram" },
  linkedin: { maxChars: 3000, name: "LinkedIn" },
} as const;

/**
 * Get character count info for each platform.
 */
export function getCharacterCounts(
  content: string
): Record<string, { count: number; limit: number; over: boolean }> {
  const result: Record<string, { count: number; limit: number; over: boolean }> = {};

  for (const [platform, config] of Object.entries(PLATFORM_LIMITS)) {
    result[platform] = {
      count: content.length,
      limit: config.maxChars,
      over: content.length > config.maxChars,
    };
  }

  return result;
}

// ─── Meta Graph API (Facebook + Instagram) ───────────────────────────

/**
 * Publish a post to a Facebook Page.
 * TODO: Replace with real Meta Graph API call.
 *
 * Real implementation would use:
 * POST https://graph.facebook.com/v18.0/{page-id}/feed
 * with access_token, message, link (optional)
 */
export async function publishToFacebook(
  account: SocialAccount,
  payload: SocialPostPayload
): Promise<SocialPostResult> {
  // Mock implementation
  logger.info(`[Mock] Publishing to Facebook page ${account.accountId}: ${payload.content.slice(0, 100)}`);

  return {
    success: true,
    postId: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    postUrl: `https://facebook.com/${account.accountId}/posts/mock_${Date.now()}`,
  };
}

/**
 * Publish a post to Instagram Business.
 * TODO: Replace with real Meta Graph API call.
 *
 * Real implementation would use:
 * 1. POST https://graph.facebook.com/v18.0/{ig-user-id}/media (create container)
 * 2. POST https://graph.facebook.com/v18.0/{ig-user-id}/media_publish (publish)
 */
export async function publishToInstagram(
  account: SocialAccount,
  payload: SocialPostPayload
): Promise<SocialPostResult> {
  // Mock implementation
  logger.info(`[Mock] Publishing to Instagram ${account.accountId}: ${payload.content.slice(0, 100)}`);

  if (!payload.imageUrls || payload.imageUrls.length === 0) {
    return {
      success: false,
      error: "Instagram requires at least one image",
    };
  }

  return {
    success: true,
    postId: `ig_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    postUrl: `https://instagram.com/p/mock_${Date.now()}`,
  };
}

// ─── LinkedIn API ────────────────────────────────────────────────────

/**
 * Publish a post to LinkedIn.
 * TODO: Replace with real LinkedIn API call.
 *
 * Real implementation would use:
 * POST https://api.linkedin.com/v2/ugcPosts
 * with OAuth2 access token
 */
export async function publishToLinkedIn(
  account: SocialAccount,
  payload: SocialPostPayload
): Promise<SocialPostResult> {
  // Mock implementation
  logger.info(`[Mock] Publishing to LinkedIn ${account.accountId}: ${payload.content.slice(0, 100)}`);

  return {
    success: true,
    postId: `li_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    postUrl: `https://linkedin.com/feed/update/mock_${Date.now()}`,
  };
}

// ─── OAuth Helpers ───────────────────────────────────────────────────

/**
 * Get Meta OAuth URL for Facebook/Instagram.
 * TODO: Replace with real OAuth URL when META_APP_ID is configured.
 */
export function getMetaOAuthUrl(redirectUri: string, state: string): string {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID ?? "MOCK_APP_ID";
  const scopes = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_posts",
    "instagram_basic",
    "instagram_content_publish",
  ].join(",");

  return `https://www.facebook.com/v18.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scopes}&state=${state}`;
}

/**
 * Get LinkedIn OAuth URL.
 * TODO: Replace with real OAuth URL when LINKEDIN_CLIENT_ID is configured.
 */
export function getLinkedInOAuthUrl(
  redirectUri: string,
  state: string
): string {
  const clientId = process.env.NEXT_PUBLIC_LINKEDIN_CLIENT_ID ?? "MOCK_CLIENT_ID";
  const scopes = ["w_member_social", "r_liteprofile"].join(" ");

  return `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scopes)}&state=${state}`;
}
