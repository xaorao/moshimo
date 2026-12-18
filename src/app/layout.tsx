import { LocaleProvider } from "@/lib/i18n";
import { MeProvider } from "@/lib/me";
import { ServiceWorker } from "@/components/sw-register";
import type { Metadata, Viewport } from "next";
import { Geist, IBM_Plex_Mono, Instrument_Serif, Noto_Sans_Devanagari, Noto_Sans_JP, Shippori_Mincho } from "next/font/google";
import "./globals.css";
import "./app.css";
import "@/world/world.css";

const geist = Geist({ variable: "--font-ui", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-display", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const mono = IBM_Plex_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500"] });
const mincho = Shippori_Mincho({ variable: "--font-jp-display", subsets: ["latin"], weight: ["400", "500"], preload: false });
const notoDeva = Noto_Sans_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], weight: ["400", "500"], preload: false });
const notoJp = Noto_Sans_JP({ variable: "--font-jp-ui", subsets: ["latin"], weight: ["400", "500"], preload: false });

export const metadata: Metadata = {
  title: "Moshimo — Don't just ask. Try it.",
  description: "Moshimo turns any question into a small working world you can change, rewind and compare.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F3ED" },
    { media: "(prefers-color-scheme: dark)", color: "#1B1C19" },
  ],
};

const themeScript = `try{var t=localStorage.getItem("moshimo-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${serif.variable} ${mono.variable} ${mincho.variable} ${notoJp.variable} ${notoDeva.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <LocaleProvider>
          <MeProvider>{children}</MeProvider>
          <ServiceWorker />
        </LocaleProvider>
      </body>
    </html>
  );
}
