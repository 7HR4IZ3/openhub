import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { ConvexAuthNextjsServerProvider } from "@/lib/convexAuth";
import { ServerSession } from "@/components/data/server-session";
import "./globals.css";

// Latin subsets: about a third of the full variable files the geist package
// ships. Chrome holds the first paint until preloaded fonts arrive, so their
// size is paid on every first visit.
const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  style: "normal",
  display: "swap",
});
// The italic face shares the family name, so <em> in a post finds it; it isn't
// preloaded, and a page downloads it only when it shows italic text.
const newsreaderItalic = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader-italic",
  style: "italic",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "OpenHub", template: "%s · OpenHub" },
  description: "Read open-source code and talk about it with the people who build it.",
  // Posts, profiles and collections have share images (opengraph-image.tsx); show them large.
  twitter: { card: "summary_large_image" },
  applicationName: "OpenHub",
  // Added to the home screen, OpenHub opens in its own window; the page
  // runs under the status bar and pads itself with the safe-area inset.
  appleWebApp: { capable: true, title: "OpenHub", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  // Let the bottom bar extend under the home indicator; it pads itself with safe-area insets.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f6" },
    { media: "(prefers-color-scheme: dark)", color: "#151412" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} ${newsreaderItalic.variable}`}
    >
      <body className="min-h-dvh">
        <Suspense>
          <ConvexAuthNextjsServerProvider>
            <ServerSession>{children}</ServerSession>
          </ConvexAuthNextjsServerProvider>
        </Suspense>
        {/* Vercel Web Analytics: page views only, no cookies. Inert outside Vercel. */}
        <Analytics />
      </body>
    </html>
  );
}
