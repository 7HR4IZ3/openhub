import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily("prune old feed items", { hourUTC: 4, minuteUTC: 17 }, internal.fanout.prune, {});

crons.daily("delete unused image uploads", { hourUTC: 4, minuteUTC: 41 }, internal.media.cleanup, {});

crons.daily("readable picks", { hourUTC: 5, minuteUTC: 23 }, internal.picks.refresh, {});

crons.daily("code you saved changed", { hourUTC: 6, minuteUTC: 7 }, internal.codeChecks.run, {});

crons.daily("releases of followed repositories", { hourUTC: 8, minuteUTC: 29 }, internal.releases.run, {});

crons.daily("maintainer badges", { hourUTC: 7, minuteUTC: 43 }, internal.roles.refresh, {});

crons.weekly("weekly digest", { dayOfWeek: "monday", hourUTC: 10, minuteUTC: 19 }, internal.digest.start, {});

crons.interval("trending", { minutes: 30 }, internal.trending.refresh, {});

crons.interval("topic and language lists", { minutes: 60 }, internal.tags.refreshRanks, {});

export default crons;
