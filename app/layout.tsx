import type { Metadata } from "next";
import "./globals.css";

const title = "丘陵通過点 — 5日間防衛 WWII RTS";
const description = "小銃兵・砲兵・衛生兵を指揮し、補給と作戦内スキルツリーで部隊を育てながら5日間・全15ウェーブを防衛するクォータービューWWII RTS。";
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const socialImage = `${siteUrl}/og.png`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "丘陵通過点",
  title,
  description,
  openGraph: {
    title,
    description,
    type: "website",
    locale: "ja_JP",
    images: [socialImage],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [socialImage],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
