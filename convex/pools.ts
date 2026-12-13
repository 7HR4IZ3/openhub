import { Workpool } from "@convex-dev/workpool";
import { components } from "./_generated/api";

/** Feed fan-out: writes a new post into its readers' Following feeds. */
export const fanoutPool = new Workpool(components.fanout, { maxParallelism: 4 });

/** Notification delivery that is too large for the triggering mutation. */
export const notifyPool = new Workpool(components.notify, { maxParallelism: 8 });
