/**
 * Structured logger for Convex server functions.
 * Wraps console.* so ESLint no-console rule is satisfied in one place.
 */
/* eslint-disable no-console */
export const logger = {
  info: (message: string, data?: Record<string, unknown>) => {
    console.log(
      JSON.stringify({
        ...data,
        level: "info",
        message,
        timestamp: new Date().toISOString(),
      })
    );
  },
  warn: (message: string, data?: Record<string, unknown>) => {
    console.warn(
      JSON.stringify({
        ...data,
        level: "warn",
        message,
        timestamp: new Date().toISOString(),
      })
    );
  },
  error: (message: string, data?: Record<string, unknown>) => {
    console.error(
      JSON.stringify({
        ...data,
        level: "error",
        message,
        timestamp: new Date().toISOString(),
      })
    );
  },
};
/* eslint-enable no-console */
