import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Beige Elephant — thoughtful gift exchanges",
  description: "A short friendly interview, a secret name draw, and gift ideas that actually fit.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh font-sans antialiased">
        <Providers>
          <main className="mx-auto w-full max-w-xl px-5 py-8">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
