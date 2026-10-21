import type { NextConfig } from "next";

/**
 * Security headers for every response (AUDIT.md SEC-20 / STANDARDS.md SEC-20).
 *
 * The policy is deliberately narrow. What the browser actually loads is:
 *   - same-origin HTML/JS/CSS and the same-origin /api/* proxy (the Django
 *     backend is only ever called server side, see src/lib/api/backend.ts),
 *   - the Google Fonts stylesheet that src/app/globals.css @imports, plus the
 *     woff2 files that stylesheet points at,
 *   - blob:/data: images produced by docx-preview and inline images,
 *   - a same-origin iframe for the PDF preview in DocumentViewerModal.
 */

/**
 * HSTS and upgrade-insecure-requests are only safe once the deployment
 * really terminates TLS: sending them while the site is still served over
 * plain HTTP pins browsers to a scheme that is not being served. Set
 * TLS_ENABLED=true in the environment once the domain is behind TLS.
 */
function tlsEnabled(): boolean {
  return process.env.TLS_ENABLED === "true";
}

/** React's development build uses eval to build the server-side error overlay. */
function isDev(): boolean {
  return process.env.NODE_ENV === "development";
}

/**
 * Content-Security-Policy for the app.
 *
 * `default-src 'self'` plus, per directive, only what the app needs:
 *   script-src  Next.js emits inline bootstrap scripts for the RSC payload
 *               and hydration. A nonce-based policy (proxy.ts + 'strict-dynamic')
 *               is stricter, but it forces every page to be dynamically
 *               rendered, which this app does not do.
 *   style-src   Tailwind/Next inline styles, the <style> blocks docx-preview
 *               injects into its render container, the inline style attributes
 *               in the payslip print document, and the Google Fonts @import.
 *   font-src    The webfont binaries the Google Fonts stylesheet points at.
 *   img-src     docx-preview turns images embedded in a .docx into blob: URLs;
 *               inline images use data:.
 *   frame-src   The document viewer embeds PDFs through the same-origin
 *               /api/documents/{id}/file proxy.
 */
function contentSecurityPolicy(): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev() ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' blob: data:",
    "font-src 'self' https://fonts.gstatic.com",
    "connect-src 'self'",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (tlsEnabled()) {
    directives.push("upgrade-insecure-requests");
  }

  return `${directives.join("; ")};`;
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  async headers() {
    const headers: { key: string; value: string }[] = [
      { key: "Content-Security-Policy", value: contentSecurityPolicy() },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];

    if (tlsEnabled()) {
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains",
      });
    }

    return [{ source: "/:path*", headers }];
  },
};

export default nextConfig;
