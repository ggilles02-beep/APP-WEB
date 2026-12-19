import { NextResponse, type NextRequest } from "next/server";

// Transmet l'adresse demandée aux pages et actions serveur (contrôle des droits par rubrique, lib/auth.ts).
// L'en-tête est toujours réécrit ici : une valeur envoyée par le navigateur est ignorée.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-path", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/app/:path*"] };
