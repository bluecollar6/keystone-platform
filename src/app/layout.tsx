import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { PLATFORM_NAME } from "@/lib/constants";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: PLATFORM_NAME,
  description: `${PLATFORM_NAME} — The all-in-one real estate platform for modern agents`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a href="#main-content" className="skip-to-content">
          Skip to content
        </a>
        <TooltipProvider>
          <ConvexClientProvider>{children}</ConvexClientProvider>
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
