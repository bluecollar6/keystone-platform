import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { PLATFORM_NAME } from "@/lib/constants";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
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
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ClerkProvider appearance={{ variables: { colorPrimary: "#173e38", colorBackground: "#ffffff", borderRadius: "0.5rem", fontFamily: "var(--font-inter), sans-serif" } }}>
          <a href="#main-content" className="skip-to-content">
          Skip to content
          </a>
          <TooltipProvider>
          {children}
          <Toaster />
          </TooltipProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}