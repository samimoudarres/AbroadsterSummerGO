import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  turbopack: {
    root: path.join(__dirname),
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'abroadster.vercel.app' }],
        destination: 'https://abroadster.org/:path*',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
