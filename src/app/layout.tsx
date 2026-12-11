import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "SignalOutreach — Paste Your URL. Wake Up to Ready-to-Send Leads.",
  description:
    "Zero-setup autonomous outbound. Paste 1 URL, infer ICP, scan 7 live channels, verify buying intent with AI, and send 1-click outreach.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" className="scroll-smooth">
        <head>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          <link
            href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;1,6..72,300&display=swap"
            rel="stylesheet"
          />
        </head>
        <body className="bg-canvasCream text-onyx selection:bg-onyx selection:text-paperWhite">
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
