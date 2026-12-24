import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/layout/Providers";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DirectionProvider } from "@/components/foundations/direction/direction";

// BoardUI's type scale is set in Inter with the optical-size axis; figures
// use its tabular numerals. JetBrains Mono is for code only.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-source",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Trading Terminal",
  description: "Rule One options desk: RUT and SPX bull put spreads, positions, watchlist and live chart on IBKR.",
};

// Runs before first paint so the page never flashes the wrong theme. Dark is
// the default (/status follows the device instead); an explicit choice wins. The key is shared with the
// BoardUI theme toggle in the sidebar.
const themeScript = `
try {
  var t = localStorage.getItem("boardui:theme");
  var light = t === "light" || (!t && location.pathname === "/status" && matchMedia("(prefers-color-scheme: light)").matches);
  if (!light) document.documentElement.classList.add("dark");
} catch (e) { document.documentElement.classList.add("dark"); }
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-US" dir="ltr" className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex h-screen overflow-hidden bg-background-full text-text-primary font-sans">
        <DirectionProvider locale="en-US">
          <TooltipProvider delayDuration={200}>
            <Providers>{children}</Providers>
          </TooltipProvider>
        </DirectionProvider>
      </body>
    </html>
  );
}
