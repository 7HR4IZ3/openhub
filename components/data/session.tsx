"use client";

import type { FunctionReturnType } from "convex/server";
import { createContext, useContext, type ReactNode } from "react";
import type { api } from "@/convex/_generated/api";

export type SessionViewer = FunctionReturnType<typeof api.users.viewer>;

/**
 * Who the server rendered the page for: the signed-in person from their
 * session cookie, or null when signed out. `null` context means unknown.
 */
const SessionContext = createContext<{ viewer: SessionViewer } | null>(null);

export function SessionProvider({ viewer, children }: { viewer: SessionViewer; children: ReactNode }) {
  return <SessionContext.Provider value={{ viewer }}>{children}</SessionContext.Provider>;
}

/** The server's answer to "who is reading", used until the browser's own session check finishes. */
export function useServerSession() {
  return useContext(SessionContext);
}
