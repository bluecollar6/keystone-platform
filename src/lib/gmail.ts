/**
 * Gmail Integration
 *
 * Provides Gmail API integration for email sync.
 * Currently uses mock/placeholder implementations.
 * Replace with real API calls when GOOGLE_CLIENT_ID/SECRET are configured.
 */

import { logger } from "@/lib/logger";

export interface GmailMessage {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string[];
  date: number;
  snippet: string;
  body?: string;
  labels: string[];
}

export interface GmailSyncResult {
  messages: GmailMessage[];
  nextPageToken?: string;
  resultSizeEstimate: number;
}

/**
 * Get Gmail OAuth URL.
 * TODO: Replace with real OAuth URL when GOOGLE_CLIENT_ID is configured.
 */
export function getGmailOAuthUrl(redirectUri: string, state: string): string {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "MOCK_CLIENT_ID";
  const scopes = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.metadata",
  ].join(" ");

  return `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}&access_type=offline&prompt=consent&state=${state}`;
}

/**
 * Exchange authorization code for tokens.
 * TODO: Implement with real Google OAuth2 token exchange.
 */
export async function exchangeGmailCode(
  code: string,
  _redirectUri: string
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  emailAddress: string;
}> {
  const _clientId = process.env.GOOGLE_CLIENT_ID;
  const _clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  // TODO: Real implementation
  // POST https://oauth2.googleapis.com/token
  // { code, client_id, client_secret, redirect_uri, grant_type: 'authorization_code' }

  logger.info(`[Mock] Exchanging Gmail code: ${code.slice(0, 10)}...`);

  return {
    accessToken: `mock_gmail_access_${Date.now()}`,
    refreshToken: `mock_gmail_refresh_${Date.now()}`,
    expiresIn: 3600,
    emailAddress: "agent@example.com",
  };
}

/**
 * Fetch new emails since last sync.
 * TODO: Replace with real Gmail API call.
 *
 * Real implementation would use:
 * GET https://gmail.googleapis.com/gmail/v1/users/me/messages
 * with q=after:{timestamp} and proper pagination
 */
export async function fetchNewEmails(
  accessToken: string,
  sinceTimestamp?: number,
  pageToken?: string
): Promise<GmailSyncResult> {
  logger.info(
    `[Mock] Fetching Gmail messages since ${sinceTimestamp}, page: ${pageToken}`
  );

  // Mock response
  return {
    messages: [],
    nextPageToken: undefined,
    resultSizeEstimate: 0,
  };
}

/**
 * Refresh an expired access token.
 * TODO: Implement with real Google OAuth2 token refresh.
 */
export async function refreshGmailToken(
  _refreshToken: string
): Promise<{ accessToken: string; expiresIn: number }> {
  logger.info("[Mock] Refreshing Gmail token");

  return {
    accessToken: `mock_gmail_access_refreshed_${Date.now()}`,
    expiresIn: 3600,
  };
}

/**
 * Get the authenticated user's email address.
 * TODO: Implement with real Gmail API call.
 */
export async function getGmailProfile(
  _accessToken: string
): Promise<{ emailAddress: string }> {
  logger.info("[Mock] Getting Gmail profile");

  return { emailAddress: "agent@example.com" };
}
