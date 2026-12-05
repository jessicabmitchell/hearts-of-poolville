/** @type {import('next').NextConfig} */
const nextConfig = {
  // Tag photos are shrunk in the browser first, but leave room for a large one.
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
};

export default nextConfig;
