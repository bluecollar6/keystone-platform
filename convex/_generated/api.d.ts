/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as adminApi from "../adminApi.js";
import type * as alertEngine from "../alertEngine.js";
import type * as alertEngineActions from "../alertEngineActions.js";
import type * as alerts from "../alerts.js";
import type * as assistantSpend from "../assistantSpend.js";
import type * as audiences from "../audiences.js";
import type * as auth from "../auth.js";
import type * as blog from "../blog.js";
import type * as brandWebsite from "../brandWebsite.js";
import type * as brandWebsiteActions from "../brandWebsiteActions.js";
import type * as campaigns from "../campaigns.js";
import type * as clerkWebhooks from "../clerkWebhooks.js";
import type * as communicationActions from "../communicationActions.js";
import type * as communicationLog from "../communicationLog.js";
import type * as communications from "../communications.js";
import type * as consent from "../consent.js";
import type * as contactActivity from "../contactActivity.js";
import type * as contactImport from "../contactImport.js";
import type * as contacts from "../contacts.js";
import type * as content from "../content.js";
import type * as crons from "../crons.js";
import type * as dashboardStats from "../dashboardStats.js";
import type * as dealNotices from "../dealNotices.js";
import type * as dealPeople from "../dealPeople.js";
import type * as designActions from "../designActions.js";
import type * as documents from "../documents.js";
import type * as domainActions from "../domainActions.js";
import type * as domains from "../domains.js";
import type * as dripProcessor from "../dripProcessor.js";
import type * as dripProcessorActions from "../dripProcessorActions.js";
import type * as emailBounces from "../emailBounces.js";
import type * as emailOptOut from "../emailOptOut.js";
import type * as emailSync from "../emailSync.js";
import type * as enrollments from "../enrollments.js";
import type * as favorites from "../favorites.js";
import type * as featureFlags from "../featureFlags.js";
import type * as flyerCopyActions from "../flyerCopyActions.js";
import type * as http from "../http.js";
import type * as lib_adCheck from "../lib/adCheck.js";
import type * as lib_agentTeam from "../lib/agentTeam.js";
import type * as lib_alertPlace from "../lib/alertPlace.js";
import type * as lib_assistantSpend from "../lib/assistantSpend.js";
import type * as lib_billingCatalog from "../lib/billingCatalog.js";
import type * as lib_blogPost from "../lib/blogPost.js";
import type * as lib_blogWords from "../lib/blogWords.js";
import type * as lib_brandWebsite from "../lib/brandWebsite.js";
import type * as lib_callerIp from "../lib/callerIp.js";
import type * as lib_campaignEligibility from "../lib/campaignEligibility.js";
import type * as lib_campaignStart from "../lib/campaignStart.js";
import type * as lib_campaignText from "../lib/campaignText.js";
import type * as lib_contactMatchKeys from "../lib/contactMatchKeys.js";
import type * as lib_contactPaging from "../lib/contactPaging.js";
import type * as lib_contactSource from "../lib/contactSource.js";
import type * as lib_dealRecords from "../lib/dealRecords.js";
import type * as lib_deals from "../lib/deals.js";
import type * as lib_emailBounce from "../lib/emailBounce.js";
import type * as lib_emailConsent from "../lib/emailConsent.js";
import type * as lib_emailOptOut from "../lib/emailOptOut.js";
import type * as lib_flyer from "../lib/flyer.js";
import type * as lib_flyerCopy from "../lib/flyerCopy.js";
import type * as lib_household from "../lib/household.js";
import type * as lib_lastContacted from "../lib/lastContacted.js";
import type * as lib_listingPage from "../lib/listingPage.js";
import type * as lib_logger from "../lib/logger.js";
import type * as lib_look from "../lib/look.js";
import type * as lib_marketingEmail from "../lib/marketingEmail.js";
import type * as lib_marketingReady from "../lib/marketingReady.js";
import type * as lib_mergeFields from "../lib/mergeFields.js";
import type * as lib_netSheet from "../lib/netSheet.js";
import type * as lib_newsletterText from "../lib/newsletterText.js";
import type * as lib_offerNets from "../lib/offerNets.js";
import type * as lib_offers from "../lib/offers.js";
import type * as lib_onboarding from "../lib/onboarding.js";
import type * as lib_openHouseLimits from "../lib/openHouseLimits.js";
import type * as lib_openHouseSignIn from "../lib/openHouseSignIn.js";
import type * as lib_openHouseVisits from "../lib/openHouseVisits.js";
import type * as lib_otherWorkspace from "../lib/otherWorkspace.js";
import type * as lib_permissions from "../lib/permissions.js";
import type * as lib_personalizeSave from "../lib/personalizeSave.js";
import type * as lib_photoOrder from "../lib/photoOrder.js";
import type * as lib_photoReplace from "../lib/photoReplace.js";
import type * as lib_photoRights from "../lib/photoRights.js";
import type * as lib_pinnedFetch from "../lib/pinnedFetch.js";
import type * as lib_plannedPosts from "../lib/plannedPosts.js";
import type * as lib_platformDomain from "../lib/platformDomain.js";
import type * as lib_priceChange from "../lib/priceChange.js";
import type * as lib_propertyKeeps from "../lib/propertyKeeps.js";
import type * as lib_propertyStages from "../lib/propertyStages.js";
import type * as lib_propertyVideo from "../lib/propertyVideo.js";
import type * as lib_publicForms from "../lib/publicForms.js";
import type * as lib_publicListing from "../lib/publicListing.js";
import type * as lib_recentActivity from "../lib/recentActivity.js";
import type * as lib_reportCounts from "../lib/reportCounts.js";
import type * as lib_resendSend from "../lib/resendSend.js";
import type * as lib_showings from "../lib/showings.js";
import type * as lib_smsConsent from "../lib/smsConsent.js";
import type * as lib_subdomains from "../lib/subdomains.js";
import type * as lib_tagChanges from "../lib/tagChanges.js";
import type * as lib_tagText from "../lib/tagText.js";
import type * as lib_tasks from "../lib/tasks.js";
import type * as lib_team from "../lib/team.js";
import type * as lib_templateText from "../lib/templateText.js";
import type * as lib_textHours from "../lib/textHours.js";
import type * as lib_textingDetails from "../lib/textingDetails.js";
import type * as lib_todayFollowUps from "../lib/todayFollowUps.js";
import type * as lib_unsubscribeToken from "../lib/unsubscribeToken.js";
import type * as lib_usualProperty from "../lib/usualProperty.js";
import type * as lib_verifiedDomains from "../lib/verifiedDomains.js";
import type * as lib_videoWorker from "../lib/videoWorker.js";
import type * as lib_webhookReceipt from "../lib/webhookReceipt.js";
import type * as lib_website from "../lib/website.js";
import type * as lib_withRetry from "../lib/withRetry.js";
import type * as lib_workspaceRow from "../lib/workspaceRow.js";
import type * as listingLinkActions from "../listingLinkActions.js";
import type * as listings from "../listings.js";
import type * as mockListings from "../mockListings.js";
import type * as netSheets from "../netSheets.js";
import type * as newsletterActions from "../newsletterActions.js";
import type * as newsletters from "../newsletters.js";
import type * as openHouse from "../openHouse.js";
import type * as openHouseSignIn from "../openHouseSignIn.js";
import type * as openHouseVisits from "../openHouseVisits.js";
import type * as organizations from "../organizations.js";
import type * as personalize from "../personalize.js";
import type * as portalData from "../portalData.js";
import type * as properties from "../properties.js";
import type * as propertyAssistant from "../propertyAssistant.js";
import type * as propertyAssistantActions from "../propertyAssistantActions.js";
import type * as propertyFlyer from "../propertyFlyer.js";
import type * as propertyOffers from "../propertyOffers.js";
import type * as propertyPhotoOrder from "../propertyPhotoOrder.js";
import type * as propertyPhotoReplace from "../propertyPhotoReplace.js";
import type * as propertyPrices from "../propertyPrices.js";
import type * as propertyRecords from "../propertyRecords.js";
import type * as propertyReelActions from "../propertyReelActions.js";
import type * as propertyRemove from "../propertyRemove.js";
import type * as propertyShowings from "../propertyShowings.js";
import type * as propertySocial from "../propertySocial.js";
import type * as propertyVideo from "../propertyVideo.js";
import type * as propertyVideoActions from "../propertyVideoActions.js";
import type * as propertyVideoStudioActions from "../propertyVideoStudioActions.js";
import type * as qrcodes from "../qrcodes.js";
import type * as rateLimit from "../rateLimit.js";
import type * as release from "../release.js";
import type * as scoring from "../scoring.js";
import type * as searches from "../searches.js";
import type * as seedTestData from "../seedTestData.js";
import type * as showings from "../showings.js";
import type * as sms from "../sms.js";
import type * as smsActions from "../smsActions.js";
import type * as smsRegistration from "../smsRegistration.js";
import type * as social from "../social.js";
import type * as stripe from "../stripe.js";
import type * as stripeActions from "../stripeActions.js";
import type * as subdomains from "../subdomains.js";
import type * as tags from "../tags.js";
import type * as tasksCrud from "../tasksCrud.js";
import type * as templates from "../templates.js";
import type * as today from "../today.js";
import type * as transactions from "../transactions.js";
import type * as trialManager from "../trialManager.js";
import type * as unsubscribe from "../unsubscribe.js";
import type * as unsubscribeActions from "../unsubscribeActions.js";
import type * as usage from "../usage.js";
import type * as users from "../users.js";
import type * as verification from "../verification.js";
import type * as verificationActions from "../verificationActions.js";
import type * as webhookReceipts from "../webhookReceipts.js";
import type * as websiteSettings from "../websiteSettings.js";
import type * as weeklyReport from "../weeklyReport.js";
import type * as weeklyReportActions from "../weeklyReportActions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  adminApi: typeof adminApi;
  alertEngine: typeof alertEngine;
  alertEngineActions: typeof alertEngineActions;
  alerts: typeof alerts;
  assistantSpend: typeof assistantSpend;
  audiences: typeof audiences;
  auth: typeof auth;
  blog: typeof blog;
  brandWebsite: typeof brandWebsite;
  brandWebsiteActions: typeof brandWebsiteActions;
  campaigns: typeof campaigns;
  clerkWebhooks: typeof clerkWebhooks;
  communicationActions: typeof communicationActions;
  communicationLog: typeof communicationLog;
  communications: typeof communications;
  consent: typeof consent;
  contactActivity: typeof contactActivity;
  contactImport: typeof contactImport;
  contacts: typeof contacts;
  content: typeof content;
  crons: typeof crons;
  dashboardStats: typeof dashboardStats;
  dealNotices: typeof dealNotices;
  dealPeople: typeof dealPeople;
  designActions: typeof designActions;
  documents: typeof documents;
  domainActions: typeof domainActions;
  domains: typeof domains;
  dripProcessor: typeof dripProcessor;
  dripProcessorActions: typeof dripProcessorActions;
  emailBounces: typeof emailBounces;
  emailOptOut: typeof emailOptOut;
  emailSync: typeof emailSync;
  enrollments: typeof enrollments;
  favorites: typeof favorites;
  featureFlags: typeof featureFlags;
  flyerCopyActions: typeof flyerCopyActions;
  http: typeof http;
  "lib/adCheck": typeof lib_adCheck;
  "lib/agentTeam": typeof lib_agentTeam;
  "lib/alertPlace": typeof lib_alertPlace;
  "lib/assistantSpend": typeof lib_assistantSpend;
  "lib/billingCatalog": typeof lib_billingCatalog;
  "lib/blogPost": typeof lib_blogPost;
  "lib/blogWords": typeof lib_blogWords;
  "lib/brandWebsite": typeof lib_brandWebsite;
  "lib/callerIp": typeof lib_callerIp;
  "lib/campaignEligibility": typeof lib_campaignEligibility;
  "lib/campaignStart": typeof lib_campaignStart;
  "lib/campaignText": typeof lib_campaignText;
  "lib/contactMatchKeys": typeof lib_contactMatchKeys;
  "lib/contactPaging": typeof lib_contactPaging;
  "lib/contactSource": typeof lib_contactSource;
  "lib/dealRecords": typeof lib_dealRecords;
  "lib/deals": typeof lib_deals;
  "lib/emailBounce": typeof lib_emailBounce;
  "lib/emailConsent": typeof lib_emailConsent;
  "lib/emailOptOut": typeof lib_emailOptOut;
  "lib/flyer": typeof lib_flyer;
  "lib/flyerCopy": typeof lib_flyerCopy;
  "lib/household": typeof lib_household;
  "lib/lastContacted": typeof lib_lastContacted;
  "lib/listingPage": typeof lib_listingPage;
  "lib/logger": typeof lib_logger;
  "lib/look": typeof lib_look;
  "lib/marketingEmail": typeof lib_marketingEmail;
  "lib/marketingReady": typeof lib_marketingReady;
  "lib/mergeFields": typeof lib_mergeFields;
  "lib/netSheet": typeof lib_netSheet;
  "lib/newsletterText": typeof lib_newsletterText;
  "lib/offerNets": typeof lib_offerNets;
  "lib/offers": typeof lib_offers;
  "lib/onboarding": typeof lib_onboarding;
  "lib/openHouseLimits": typeof lib_openHouseLimits;
  "lib/openHouseSignIn": typeof lib_openHouseSignIn;
  "lib/openHouseVisits": typeof lib_openHouseVisits;
  "lib/otherWorkspace": typeof lib_otherWorkspace;
  "lib/permissions": typeof lib_permissions;
  "lib/personalizeSave": typeof lib_personalizeSave;
  "lib/photoOrder": typeof lib_photoOrder;
  "lib/photoReplace": typeof lib_photoReplace;
  "lib/photoRights": typeof lib_photoRights;
  "lib/pinnedFetch": typeof lib_pinnedFetch;
  "lib/plannedPosts": typeof lib_plannedPosts;
  "lib/platformDomain": typeof lib_platformDomain;
  "lib/priceChange": typeof lib_priceChange;
  "lib/propertyKeeps": typeof lib_propertyKeeps;
  "lib/propertyStages": typeof lib_propertyStages;
  "lib/propertyVideo": typeof lib_propertyVideo;
  "lib/publicForms": typeof lib_publicForms;
  "lib/publicListing": typeof lib_publicListing;
  "lib/recentActivity": typeof lib_recentActivity;
  "lib/reportCounts": typeof lib_reportCounts;
  "lib/resendSend": typeof lib_resendSend;
  "lib/showings": typeof lib_showings;
  "lib/smsConsent": typeof lib_smsConsent;
  "lib/subdomains": typeof lib_subdomains;
  "lib/tagChanges": typeof lib_tagChanges;
  "lib/tagText": typeof lib_tagText;
  "lib/tasks": typeof lib_tasks;
  "lib/team": typeof lib_team;
  "lib/templateText": typeof lib_templateText;
  "lib/textHours": typeof lib_textHours;
  "lib/textingDetails": typeof lib_textingDetails;
  "lib/todayFollowUps": typeof lib_todayFollowUps;
  "lib/unsubscribeToken": typeof lib_unsubscribeToken;
  "lib/usualProperty": typeof lib_usualProperty;
  "lib/verifiedDomains": typeof lib_verifiedDomains;
  "lib/videoWorker": typeof lib_videoWorker;
  "lib/webhookReceipt": typeof lib_webhookReceipt;
  "lib/website": typeof lib_website;
  "lib/withRetry": typeof lib_withRetry;
  "lib/workspaceRow": typeof lib_workspaceRow;
  listingLinkActions: typeof listingLinkActions;
  listings: typeof listings;
  mockListings: typeof mockListings;
  netSheets: typeof netSheets;
  newsletterActions: typeof newsletterActions;
  newsletters: typeof newsletters;
  openHouse: typeof openHouse;
  openHouseSignIn: typeof openHouseSignIn;
  openHouseVisits: typeof openHouseVisits;
  organizations: typeof organizations;
  personalize: typeof personalize;
  portalData: typeof portalData;
  properties: typeof properties;
  propertyAssistant: typeof propertyAssistant;
  propertyAssistantActions: typeof propertyAssistantActions;
  propertyFlyer: typeof propertyFlyer;
  propertyOffers: typeof propertyOffers;
  propertyPhotoOrder: typeof propertyPhotoOrder;
  propertyPhotoReplace: typeof propertyPhotoReplace;
  propertyPrices: typeof propertyPrices;
  propertyRecords: typeof propertyRecords;
  propertyReelActions: typeof propertyReelActions;
  propertyRemove: typeof propertyRemove;
  propertyShowings: typeof propertyShowings;
  propertySocial: typeof propertySocial;
  propertyVideo: typeof propertyVideo;
  propertyVideoActions: typeof propertyVideoActions;
  propertyVideoStudioActions: typeof propertyVideoStudioActions;
  qrcodes: typeof qrcodes;
  rateLimit: typeof rateLimit;
  release: typeof release;
  scoring: typeof scoring;
  searches: typeof searches;
  seedTestData: typeof seedTestData;
  showings: typeof showings;
  sms: typeof sms;
  smsActions: typeof smsActions;
  smsRegistration: typeof smsRegistration;
  social: typeof social;
  stripe: typeof stripe;
  stripeActions: typeof stripeActions;
  subdomains: typeof subdomains;
  tags: typeof tags;
  tasksCrud: typeof tasksCrud;
  templates: typeof templates;
  today: typeof today;
  transactions: typeof transactions;
  trialManager: typeof trialManager;
  unsubscribe: typeof unsubscribe;
  unsubscribeActions: typeof unsubscribeActions;
  usage: typeof usage;
  users: typeof users;
  verification: typeof verification;
  verificationActions: typeof verificationActions;
  webhookReceipts: typeof webhookReceipts;
  websiteSettings: typeof websiteSettings;
  weeklyReport: typeof weeklyReport;
  weeklyReportActions: typeof weeklyReportActions;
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

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  visitorLimits: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"visitorLimits">;
};
