/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 濾鏡設定器的範例照（朋友的照片，不放 public，見 app/api/tuner/sample）
  outputFileTracingIncludes: { '/api/tuner/sample': ['./private/tuner/**'], '/api/admin/film/sound': ['./private/film/**'] },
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
      // 模型網址帶模型版本號（lib/modelUrl MODEL_VERSION），內容不會變，讓手機長期快取，第二次開不用再下載
      source: '/models/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    }];
  },
};
export default nextConfig;
