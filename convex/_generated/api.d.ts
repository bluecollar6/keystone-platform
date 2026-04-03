/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as campaigns from "../campaigns.js";
import type * as clerkWebhooks from "../clerkWebhooks.js";
import type * as communicationActions from "../communicationActions.js";
import type * as communicationLog from "../communicationLog.js";
import type * as communications from "../communications.js";
import type * as crons from "../crons.js";
import type * as dripProcessor from "../dripProcessor.js";
import type * as dripProcessorActions from "../dripProcessorActions.js";
import type * as enrollments from "../enrollments.js";
import type * as featureFlags from "../featureFlags.js";
import type * as http from "../http.js";
import type * as lib_permissions from "../lib/permissions.js";
import type * as lib_withRetry from "../lib/withRetry.js";
import type * as organizations from "../organizations.js";
import type * as sms from "../sms.js";
import type * as smsActions from "../smsActions.js";
import type * as tags from "../tags.js";
import type * as templates from "../templates.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  campaigns: typeof campaigns;
  clerkWebhooks: typeof clerkWebhooks;
  communicationActions: typeof communicationActions;
  communicationLog: typeof communicationLog;
  communications: typeof communications;
  crons: typeof crons;
  dripProcessor: typeof dripProcessor;
  dripProcessorActions: typeof dripProcessorActions;
  enrollments: typeof enrollments;
  featureFlags: typeof featureFlags;
  http: typeof http;
  "lib/permissions": typeof lib_permissions;
  "lib/withRetry": typeof lib_withRetry;
  organizations: typeof organizations;
  sms: typeof sms;
  smsActions: typeof smsActions;
  tags: typeof tags;
  templates: typeof templates;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
