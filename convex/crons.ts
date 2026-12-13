import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily("prune old feed items", { hourUTC: 4, minuteUTC: 17 }, internal.fanout.prune, {});

crons.interval("trending", { minutes: 30 }, internal.trending.refresh, {});

export default crons;
