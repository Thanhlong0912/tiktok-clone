/** @type {import('next').NextConfig} */
const nextConfig = {
  // Compiled in, so an error report says which deployment it came from.
  env: {
    APP_ENVIRONMENT: process.env.VERCEL_ENV ?? 'development',
    APP_RELEASE: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
  },
  poweredByHeader: false,
  // The app uses plain <img>, so nothing needs /_next/image.
  images: { unoptimized: true },
  // Wait for the link preview tags for everyone, as Next 13 did. By default only
  // crawlers Next knows get them in <head>, which leaves out Zalo and Telegram.
  htmlLimitedBots: /.*/,
  // `next dev` would otherwise write an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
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
