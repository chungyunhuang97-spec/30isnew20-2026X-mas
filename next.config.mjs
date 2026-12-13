/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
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
