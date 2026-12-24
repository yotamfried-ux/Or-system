import type { NextConfig } from "next";

// SEC05: strict API headers; UI pages get a nonce-based CSP from src/proxy.ts.
const apiCsp = [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }];
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const config: NextConfig = {
  poweredByHeader: false,
  // Lets parallel review servers use separate build directories (local only).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Keep repository agent instructions authoritative (no auto-appended block).
  agentRules: false,
  // Local review stack is served on 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // The dev badge overlays review captures.
  devIndicators: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: apiCsp },
      // The proxy skips these files, so a repeat view costs no request for a week.
      { source: "/exercises/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
      { source: "/or/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
      // Mail clients load the header of our messages from their own origin.
      { source: "/or/mail-header.png", headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }] },
    ];
  },
};

export default config;
