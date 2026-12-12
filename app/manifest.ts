import type { MetadataRoute } from 'next';

/** 加到主畫面時用的名稱與圖示（圖示來自 Figma 導覽列中間的聖誕樹） */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '30 is the New 20',
    short_name: '30 is New 20',
    description: '2026 聖誕首映夜',
    start_url: '/home',
    display: 'standalone',
    background_color: '#0B0708',
    theme_color: '#0B0708',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
