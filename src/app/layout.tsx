import type { Metadata } from "next";
import { config } from "@/lib/config";
import { Archivo } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = { title: { default: config.storeName, template: `%s – ${config.storeName}` }, description: `Laptops, components and computer peripherals from ${config.storeName}` };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang={config.locale.split("-")[0]} className={archivo.variable}><body>{children}</body></html>;
}
