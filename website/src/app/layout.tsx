import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import { site } from "@/lib/content";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: {
    default: `${site.name} | Professional Audio, Video & Lighting | ${site.location}`,
    template: `%s | ${site.name}`,
  },
  description: site.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} h-full`}
    >
      <body className="min-h-full flex flex-col bg-obsidian text-bone">{children}</body>
    </html>
  );
}
