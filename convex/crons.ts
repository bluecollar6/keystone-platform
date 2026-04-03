import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Process drip campaign enrollments daily at 9am UTC
crons.daily(
  "process-drip-enrollments",
  { hourUTC: 9, minuteUTC: 0 },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internal as any).dripProcessorActions.processDueEnrollments
);

export default crons;
