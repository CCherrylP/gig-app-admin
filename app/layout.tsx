import type { Metadata } from "next";
import { connection } from "next/server";
import { Geist, Geist_Mono, Nunito } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "sonner";

// NUNITO, the whole AdHoc app's face (gig-app constants/typography.ts): one
// family, the body at 400–700 and headings at 800. Two variables off one
// family so the kit's font-sans / font-heading slots both resolve to it.
const nunito = Nunito({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-sans",
});

const nunitoHeading = Nunito({
  subsets: ["latin"],
  weight: ["800", "900"],
  variable: "--font-heading",
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AdHoc Admin Dashboard",
  description: "Certificate reviews and invoice confirmations for AdHoc.",
};

/** Rendered per request, so each page gets the CSP nonce set in proxy.ts. */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  return (
    <html
      lang="en"
      className={cn(
        "h-full",
        "antialiased",
        geistSans.variable,
        geistMono.variable,
        "font-sans",
        nunito.variable,
        nunitoHeading.variable,
      )}
    >
      <body className="min-h-full flex flex-col overflow-x-hidden">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
