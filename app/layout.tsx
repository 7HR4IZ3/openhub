import type { Metadata, Viewport } from "next";
import { Newsreader } from "next/font/google";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Suspense, type ReactNode } from "react";
import { ConvexAuthNextjsServerProvider } from "@/lib/convexAuth";
import { ServerSession } from "@/components/data/server-session";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  style: ["normal", "italic"],
  display: "swap",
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
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${newsreader.variable}`}>
      <body className="min-h-dvh">
        <Suspense>
          <ConvexAuthNextjsServerProvider>
            <ServerSession>{children}</ServerSession>
          </ConvexAuthNextjsServerProvider>
        </Suspense>
      </body>
    </html>
  );
}
