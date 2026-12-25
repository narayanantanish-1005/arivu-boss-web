import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arivu Boss — Voice-to-Desktop Multi-Agent System",
  description:
    "Speak from your laptop or phone mic via HTTPS QR pairing so Arivu, Guru, and Mahadev execute verified tasks on your Windows desktop.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
