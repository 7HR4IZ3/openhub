import { httpRouter } from "convex/server";
import { CONNECT_PATH, connectCallback } from "./githubTokens";

// The app's own HTTP routes. Sign-in's callback is the auth component's
// (`/oauth/github/callback`, mounted in convex.config.ts).
const http = httpRouter();

http.route({ path: CONNECT_PATH, method: "GET", handler: connectCallback });

export default http;
