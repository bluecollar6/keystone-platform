import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Inter, Marcellus } from "next/font/google";
import { PLATFORM_NAME } from "@/lib/constants";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const marcellus = Marcellus({
  variable: "--font-marcellus",
  subsets: ["latin"],
  weight: "400",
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
      className={`${inter.variable} ${marcellus.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ClerkProvider appearance={{
            variables: { colorPrimary: "#123f35", colorBackground: "#fffdf8", borderRadius: "0.375rem", fontFamily: "var(--font-inter), sans-serif" },
            elements: {
              cardBox: "shadow-lg ring-1 ring-[#1b2a25]/5",
              headerTitle: "font-display text-xl font-normal",
              formButtonPrimary: "bg-primary text-primary-foreground shadow-none hover:bg-forest-soft",
              footer: "bg-surface-container-low",
            },
          }}>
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