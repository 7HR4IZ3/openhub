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
import type * as bookmarks from "../bookmarks.js";
import type * as codeChecks from "../codeChecks.js";
import type * as codeRefs from "../codeRefs.js";
import type * as collections from "../collections.js";
import type * as crons from "../crons.js";
import type * as fanout from "../fanout.js";
import type * as feedWrite from "../feedWrite.js";
import type * as feeds from "../feeds.js";
import type * as functions from "../functions.js";
import type * as gists from "../gists.js";
import type * as github from "../github.js";
import type * as githubTokens from "../githubTokens.js";
import type * as guards from "../guards.js";
import type * as http from "../http.js";
import type * as limits from "../limits.js";
import type * as media from "../media.js";
import type * as mentions from "../mentions.js";
import type * as migrations from "../migrations.js";
import type * as digest from "../digest.js";
import type * as drafts from "../drafts.js";
import type * as model from "../model.js";
import type * as moderation from "../moderation.js";
import type * as notifications from "../notifications.js";
import type * as owners from "../owners.js";
import type * as notify from "../notify.js";
import type * as polls from "../polls.js";
import type * as pools from "../pools.js";
import type * as posts from "../posts.js";
import type * as network from "../network.js";
import type * as people from "../people.js";
import type * as picks from "../picks.js";
import type * as privacy from "../privacy.js";
import type * as quote from "../quote.js";
import type * as ranking from "../ranking.js";
import type * as reports from "../reports.js";
import type * as releases from "../releases.js";
import type * as repoStats from "../repoStats.js";
import type * as repos from "../repos.js";
import type * as roleWrite from "../roleWrite.js";
import type * as roles from "../roles.js";
import type * as scheduledPosts from "../scheduledPosts.js";
import type * as search from "../search.js";
import type * as snippets from "../snippets.js";
import type * as social from "../social.js";
import type * as tagWrite from "../tagWrite.js";
import type * as tags from "../tags.js";
import type * as tourSeed from "../tourSeed.js";
import type * as tourSeedData from "../tourSeedData.js";
import type * as tours from "../tours.js";
import type * as trending from "../trending.js";
import type * as triggers from "../triggers.js";
import type * as users from "../users.js";
import type * as views from "../views.js";
import type * as visibility from "../visibility.js";

import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  bookmarks: typeof bookmarks;
  codeChecks: typeof codeChecks;
  codeRefs: typeof codeRefs;
  collections: typeof collections;
  crons: typeof crons;
  fanout: typeof fanout;
  feedWrite: typeof feedWrite;
  feeds: typeof feeds;
  functions: typeof functions;
  gists: typeof gists;
  github: typeof github;
  githubTokens: typeof githubTokens;
  guards: typeof guards;
  http: typeof http;
  limits: typeof limits;
  media: typeof media;
  mentions: typeof mentions;
  migrations: typeof migrations;
  digest: typeof digest;
  drafts: typeof drafts;
  model: typeof model;
  moderation: typeof moderation;
  notifications: typeof notifications;
  owners: typeof owners;
  notify: typeof notify;
  polls: typeof polls;
  pools: typeof pools;
  posts: typeof posts;
  network: typeof network;
  people: typeof people;
  picks: typeof picks;
  privacy: typeof privacy;
  quote: typeof quote;
  ranking: typeof ranking;
  reports: typeof reports;
  releases: typeof releases;
  repoStats: typeof repoStats;
  repos: typeof repos;
  roleWrite: typeof roleWrite;
  roles: typeof roles;
  scheduledPosts: typeof scheduledPosts;
  search: typeof search;
  snippets: typeof snippets;
  social: typeof social;
  tagWrite: typeof tagWrite;
  tags: typeof tags;
  tourSeed: typeof tourSeed;
  tourSeedData: typeof tourSeedData;
  tours: typeof tours;
  trending: typeof trending;
  triggers: typeof triggers;
  users: typeof users;
  views: typeof views;
  visibility: typeof visibility;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authGithub: import("@convex-dev/auth/components/github/_generated/component.js").ComponentApi<"authGithub">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  migrations: import("@convex-dev/migrations/_generated/component.js").ComponentApi<"migrations">;
  fanout: import("@convex-dev/workpool/_generated/component.js").ComponentApi<"fanout">;
  notify: import("@convex-dev/workpool/_generated/component.js").ComponentApi<"notify">;
  shardedCounter: import("@convex-dev/sharded-counter/_generated/component.js").ComponentApi<"shardedCounter">;
};
