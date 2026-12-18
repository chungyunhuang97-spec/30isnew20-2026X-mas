/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 12/18：切分頁要一點就換。看過的分頁 30 秒內直接用手機裡的版本（資料有變的地方都會 router.refresh 或自己輪詢）
  experimental: { staleTimes: { dynamic: 30, static: 180 } },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self)' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    }, {
      // 模型網址帶部署版本號，內容不會變，讓手機快取一週，第二次開幾乎不用再下載
      source: '/models/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }],
    }];
  },
};
export default nextConfig;
