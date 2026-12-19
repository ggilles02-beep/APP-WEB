import type { NextConfig } from "next";

// En-têtes de sécurité (audit 18 déc.). Pas de Content-Security-Policy ni de Permissions-Policy : l'impression directe (USB/série)
// et les aperçus en cadre de même origine en dépendent ; à étudier avec le test d'intrusion.
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=15552000; includeSubDomains" }] : []),
        ],
      },
    ];
  },
};

export default nextConfig;
