import type { Metadata, Viewport } from "next";
import "./globals.css";

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const about = "A first-person night shift in a Bengaluru office. Fix real JavaScript before sunrise, and work out which colleague is breaking it on purpose. Play alone against bots, or with friends.";

export const metadata: Metadata = {
  metadataBase: site ? new URL(`https://${site}`) : undefined,
  title: { default: "CodeLafda: somebody here is breaking prod", template: "%s | CodeLafda" },
  description: about,
  openGraph: { title: "CodeLafda", description: about, type: "website" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f1315" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <head><link rel="preload" href="/fonts/hanken.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /></head>
      <body>{children}</body>
    </html>
  );
}
