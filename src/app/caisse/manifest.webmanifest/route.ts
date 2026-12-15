export function GET() {
  return Response.json({
    name: "Caisse", short_name: "Caisse", start_url: "/caisse", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#0c3558",
    icons: [{ src: "/caisse-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  }, { headers: { "Content-Type": "application/manifest+json" } });
}
