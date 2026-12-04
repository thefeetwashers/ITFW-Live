/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The portal is served at immigration.niptei.com/app (Dec 3, 2026):
  // the public site stays at the root of immigration.niptei.com; the
  // portal lives under /app. <Link> and router navigation are prefixed
  // automatically; fetch(), raw <a> anchors and window.location must
  // use src/lib/apiPath.ts (apiUrl / appPath / withBase).
  basePath: "/app",
};
module.exports = nextConfig;
