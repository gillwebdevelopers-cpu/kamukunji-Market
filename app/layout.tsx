import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Navbar, { BottomNavigation, NavigationProvider } from "@/components/Navbar";
import { MarketplaceUIProvider } from "@/components/MarketplaceUIProvider";
import CookieBanner from "@/components/CookieBanner";
import FloatingCart from "@/components/FloatingCart";
import BackgroundUploadProvider from "@/components/BackgroundUploadProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kamukunji Market | Shop the stalls",
  description:
    "Discover Kamukunji traders, shop local, and find your favorite stall in person.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col pb-16">
        <NavigationProvider>
          <MarketplaceUIProvider>
            <BackgroundUploadProvider>
              <Navbar />
              <FloatingCart />
              {children}
              <CookieBanner />
            </BackgroundUploadProvider>
          </MarketplaceUIProvider>
          <BottomNavigation />
        </NavigationProvider>
      </body>
    </html>
  );
}
