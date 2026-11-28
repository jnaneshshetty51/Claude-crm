const prod = process.env.NODE_ENV === "production";
const https = prod && process.env.INSECURE_COOKIES !== "1";

// The page-level Content-Security-Policy (with a per-request nonce) is set in src/middleware.ts.
const security = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

// Server Actions only accept same-origin requests. Behind a proxy that rewrites the Host header, list the public host here.
const appHost = process.env.APP_URL ? new URL(process.env.APP_URL).host : null;

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "10mb", ...(appHost ? { allowedOrigins: [appHost] } : {}) } },
  serverExternalPackages: ["exceljs", "nodemailer"],
  async headers() {
    return [{ source: "/(.*)", headers: security }, { source: "/api/(.*)", headers: [{ key: "Cache-Control", value: "no-store" }] }];
  },
};
export default nextConfig;
