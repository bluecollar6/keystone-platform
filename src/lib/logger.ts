/**
 * Client-side logger.
 * Wraps console.* so ESLint no-console rule is satisfied in one place.
 */
/* eslint-disable no-console */
export const logger = {
  info: (message: string, data?: Record<string, unknown>) => {
    if (process.env.NODE_ENV === "development") {
      console.log(`[INFO] ${message}`, data ?? "");
    }
  },
  warn: (message: string, data?: Record<string, unknown>) => {
    console.warn(`[WARN] ${message}`, data ?? "");
  },
  error: (message: string, data?: Record<string, unknown>) => {
    console.error(`[ERROR] ${message}`, data ?? "");
  },
};
/* eslint-enable no-console */
