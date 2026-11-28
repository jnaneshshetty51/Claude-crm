import type { Metadata, Viewport } from "next";
import "./globals.css";

export const dynamic = "force-dynamic"; // pages are per-request so Next can stamp the CSP nonce on its scripts

export const metadata: Metadata = {
  title: { default: "Atlas CRM", template: "%s · Atlas CRM" },
  description: "A modular CRM. Sales module: leads, calls and pipeline.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f5f7" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
