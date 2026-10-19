import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Understanding Model — MVP",
  description:
    "Learn how language models work. Explore, inspect, and challenge an AI's model of your understanding.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
