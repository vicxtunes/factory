import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Geist_Mono, Outfit } from "next/font/google";
import localFont from "next/font/local";
import { SerwistProvider } from "@serwist/turbopack/react";
import { Toaster } from "@repo/ui/Toaster";
import { OfflineBanner } from "@repo/ui/pwa/OfflineBanner";
import { ReleaseWatch } from "@repo/ui/pwa/ReleaseWatch";
import { TransferTray } from "@repo/ui/transfers/TransferTray";
import { Alexis } from "@repo/ui/assistant/Alexis";
import { InstallCapture } from "@repo/ui/pwa/InstallCapture";
import { NavigationProgress } from "@repo/ui/pwa/NavigationProgress";
import { KeepFresh } from "@repo/ui/navigation/KeepFresh";
import { TestCopyBanner } from "@repo/ui/TestCopyBanner";
import { BackHistory } from "@repo/ui/navigation/back";
import { SIDEBAR_COOKIE } from "@repo/ui/navigation/sidebar-init";
import { CurrencySymbolProvider, DisplayCurrencyProvider } from "@repo/lib/currency/CurrencySymbolProvider";
import { BASE_CURRENCY } from "@repo/lib/currency/format";
import { clientCurrency } from "@repo/lib/currency/server";
import { DEFAULT_CURRENCY_SYMBOL } from "@repo/lib/currency/format";
import { fetchBaseCurrencySymbol, fetchCurrencies } from "@repo/lib/queries";
import { CurrencyChoices } from "./currency-switcher";
import { IdleLock } from "./idle-lock";
import { cancelAlexis, confirmAlexis, uploadedAlexis } from "./alexis-actions";

/** Where each kind of person's full Alexis page is in this app. */
const ALEXIS_PAGES = { client: "/alexis" };
import { APP_IDENTITY as app } from "./identity";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The heavy grotesque for the ad-flyer headlines (packages/ui/ads flyer templates):
// Cabinet Grotesk Extrabold, self-hosted (ITF Free Font License, ./fonts). The
// flyer canvas reads it off --font-flyer. Not the app's own UI font.
const flyerFont = localFont({
  src: "./fonts/CabinetGrotesk-Variable.woff2",
  weight: "100 900",
  variable: "--font-flyer",
});

// The ad-flyer body text (services, numbers, name): Montserrat, self-hosted (OFL,
// ./fonts). The flyer canvas reads it off --font-flyer-body.
const flyerBodyFont = localFont({
  src: "./fonts/Montserrat-Variable.woff2",
  weight: "100 900",
  variable: "--font-flyer-body",
});

// Links in share previews (WhatsApp, Facebook, …) must be full addresses: the
// portal's own, from NEXT_PUBLIC_CLIENT_ORIGIN (https://www.amingspace.com).
const origin = process.env.NEXT_PUBLIC_CLIENT_ORIGIN;

export const metadata: Metadata = {
  ...(origin ? { metadataBase: new URL(origin) } : {}),
  title: { default: app.title, template: `%s - ${app.name}` },
  description: app.description,
  applicationName: app.shortName,
  // Set here, not as app/favicon.ico & co (which Next adds to every page), so
  // a studio's pages can replace them with their own ([slug]/layout.tsx).
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "256x256" },
      { url: "/icon.png", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/apple-icon.png", sizes: "180x180" },
  },
  // The picture a shared link shows (WhatsApp, Facebook…): without one they used the small icon, once Vercel's triangle (owner, 2026-11-22).
  openGraph: { siteName: app.name, title: app.title, description: app.description, type: "website", images: [{ url: "/og.png", width: 1200, height: 630, alt: app.name }] },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
  // iOS uses this for the home-screen label.
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: app.shortName,
  },
};

export const viewport: Viewport = {
  themeColor: "#f67413",
  width: "device-width",
  initialScale: 1,
  // App-like feel: no pinch-zoom, and the page never rescales itself. Also
  // extends the layout under the notch/home indicator (safe-area padding is
  // already handled where it matters, e.g. the home bar).
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Never let a failed lookup take the whole app down — fall back to UGX.
  const symbol = await fetchBaseCurrencySymbol().catch(() => DEFAULT_CURRENCY_SYMBOL);
  // The currency the client chose in the top bar (UGX by default); amounts are stored in UGX.
  const [currency, choices] = await Promise.all([
    clientCurrency().catch(() => BASE_CURRENCY),
    fetchCurrencies(true).catch(() => []),
  ]);
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${geistMono.variable} ${flyerFont.variable} ${flyerBodyFont.variable} h-full antialiased`}
      // A collapsed sidebar, as this browser last left it (packages/ui/navigation/sidebar.tsx).
      data-sidebar={(await cookies()).get(SIDEBAR_COOKIE)?.value === "1" ? "collapsed" : undefined}
    >
      <body className="min-h-full flex flex-col">
        <TestCopyBanner />
        <SerwistProvider swUrl="/serwist/sw.js">
          <InstallCapture />
          <OfflineBanner showBanner={false} />
          <TransferTray />
          <ReleaseWatch />
          <Toaster />
          <Alexis actions={{ confirm: confirmAlexis, cancel: cancelAlexis, uploaded: uploadedAlexis }} pages={ALEXIS_PAGES} />
          <NavigationProgress />
          <BackHistory />
          <KeepFresh />
          <IdleLock />
          <CurrencySymbolProvider symbol={symbol}>
            <DisplayCurrencyProvider currency={currency}>
              <CurrencyChoices choices={choices.map((c) => ({ code: c.code, label: c.label }))}>{children}</CurrencyChoices>
            </DisplayCurrencyProvider>
          </CurrencySymbolProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
