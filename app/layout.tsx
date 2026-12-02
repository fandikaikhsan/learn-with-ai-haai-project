import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Understanding Model — Learn, inspect, correct",
  description:
    "Learn through focused activities. Inspect the evidence behind provisional AI assessments and correct them when they feel wrong.",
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
