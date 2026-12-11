/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@documind/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
