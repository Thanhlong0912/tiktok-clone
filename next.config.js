/** @type {import('next').NextConfig} */
const nextConfig = {
  // Compiled in, so an error report says which deployment it came from.
  env: {
    APP_ENVIRONMENT: process.env.VERCEL_ENV ?? 'development',
    APP_RELEASE: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
  },
  webpack: (config, {isServer}) => {
    // Add a rule to handle the canvas.node binaty module
    config.module.rules.push({ test: /\.node$/, use: 'raw-loader'});

    // Exclude canvas from being processed bt Next.js in the brower
    if(!isServer) config.externals.push('canvas');
    return config;
  }
}

module.exports = nextConfig
