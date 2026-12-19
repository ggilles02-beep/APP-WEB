export function GET() {
  return Response.json({
    name: "Rivtek Gestion commerciale", short_name: "Gestion commerciale", start_url: "/app", scope: "/app", display: "standalone", background_color: "#ffffff", theme_color: "#0e3a5f",
    icons: [{ src: "/logo/rivtek-gestion-icone-192.png", sizes: "192x192", type: "image/png" }, { src: "/logo/rivtek-gestion-icone-512.png", sizes: "512x512", type: "image/png" }, { src: "/logo/rivtek-gestion-icone.svg", sizes: "any", type: "image/svg+xml" }],
  }, { headers: { "Content-Type": "application/manifest+json" } });
}
