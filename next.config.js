/** @type {import('next').NextConfig} */
const nextConfig = {
  // Compiled in, so an error report says which deployment it came from.
  env: {
    APP_ENVIRONMENT: process.env.VERCEL_ENV ?? 'development',
    APP_RELEASE: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
  },
  poweredByHeader: false,
  // The app uses plain <img>, so nothing needs /_next/image, and known holes in
  // it (see docs/audit-2027-01-02.md) are only closed in later major versions.
  images: { unoptimized: true },
  webpack: (config) => {
    // image-js, used for profile pictures, asks for this native module when it
    // finds itself in Node. It is not installed and the browser has its own.
    config.externals.push('canvas')
    return config
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Not a full policy: scripts, media and API calls go to hosts that
          // differ per environment. These four do not depend on any.
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
          // frame-ancestors, for browsers that do not know it.
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
