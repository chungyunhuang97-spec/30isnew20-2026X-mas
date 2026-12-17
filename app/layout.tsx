import './globals.css';
import type { Metadata, Viewport } from 'next';

const DESC = '12/22 起每天唱一句，把樹點亮。12.25 首映夜見。';
export const metadata: Metadata = {
  metadataBase: new URL('https://30-is-the-new-20.vercel.app'),
  title: '30 is the New 20',
  description: DESC,
  // LINE 群組貼連結時的預覽卡（public/og.png，1200x630，之後換成 Joe 設計的版本只要覆蓋這張圖）
  openGraph: { type: 'website', siteName: '30 is the New 20', title: '《30 is the New 20》聖誕首映夜', description: DESC, images: [{ url: '/og.png', width: 1200, height: 630, alt: '30 is the New 20 聖誕首映夜' }] },
  twitter: { card: 'summary_large_image', title: '《30 is the New 20》聖誕首映夜', description: DESC, images: ['/og.png'] },
  robots: { index: false, follow: false },
  appleWebApp: { title: '30 is New 20', statusBarStyle: 'black-translucent' },
};
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0B0708',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Raleway:wght@200;300;400;500;600;700&family=Syne:wght@700&family=Noto+Sans+TC:wght@300;400;500&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
