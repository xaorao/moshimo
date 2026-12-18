import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

const appPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval' https://cdn.jsdelivr.net" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: https://cdn.jsdelivr.net" : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const sandboxPolicy = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' blob:",
  "worker-src blob:",
  "style-src 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  "sandbox allow-scripts",
].join("; ");

const common = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      { source: "/((?!embed/|sandbox\\.html).*)", headers: [...common, { key: "Content-Security-Policy", value: `${appPolicy}; frame-ancestors 'none'` }, { key: "X-Frame-Options", value: "DENY" }] },
      { source: "/embed/:path*", headers: [...common, { key: "Content-Security-Policy", value: `${appPolicy}; frame-ancestors *` }] },
      { source: "/sandbox.html", headers: [...common, { key: "Content-Security-Policy", value: sandboxPolicy }] },
    ];
  },
};

export default nextConfig;
