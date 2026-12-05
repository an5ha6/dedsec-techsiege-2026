import { NextResponse, type NextRequest } from "next/server";

// cloudflared forwards the public hostname and Cloudflare adds cf-ray, so either marks a tunnel request.
// A hosted deployment (Railway) is the full app for judges, so only the laptop tunnel is citizen-only.
const hosted = !!process.env.RAILWAY_PUBLIC_DOMAIN;
const viaTunnel = (r: NextRequest) => /\.trycloudflare\.com$/i.test(r.headers.get("host") ?? "") || (!hosted && r.headers.has("cf-ray"));

const CONTROL_APIS = ["/api/simulate", "/api/commander"];

/**
 * The public tunnel link is for citizens only. The command center (/), the crew view (/field) and
 * operator actions stay on this laptop and the local network.
 */
export function proxy(request: NextRequest) {
  if (!viaTunnel(request)) return NextResponse.next();
  const { pathname } = request.nextUrl;
  if (pathname === "/" || pathname.startsWith("/field")) return NextResponse.redirect(new URL("/citizen", request.url));
  const operator =
    CONTROL_APIS.some((p) => pathname.startsWith(p)) ||
    (pathname.startsWith("/api/ledger") && request.method !== "GET") ||
    (pathname.startsWith("/api/reports") && request.method === "PATCH");
  if (operator) return Response.json({ error: "Not available on the public citizen link" }, { status: 403 });
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/field/:path*", "/api/simulate/:path*", "/api/commander/:path*", "/api/ledger/:path*", "/api/reports/:path*"],
};
