// Dashboard logins (HTTP Basic) and the API control key.
//   DASHBOARD_ADMIN_PASSWORD   user "admin": everything
//   DASHBOARD_VIEWER_PASSWORD  user "viewer": the /status page and nothing else
//   CONTROL_API_KEY            added here, server-side, to admin API calls
// With neither password set everything is open (local development).
// server.js applies the same login to WebSocket upgrades.
import { NextResponse, type NextRequest } from "next/server";

const WEBHOOK = "/api/tradingview/webhook"; // TradingView can't send a login
const VIEWER_API = new Set(["/api/bot/status", "/api/tradingview/info"]);
let warned = false;

// Compares every character so timing doesn't reveal how much matched.
function same(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function roleOf(header: string | null): "admin" | "viewer" | null {
  const admin = process.env.DASHBOARD_ADMIN_PASSWORD;
  const viewer = process.env.DASHBOARD_VIEWER_PASSWORD;
  if (!header?.startsWith("Basic ")) return null;
  let decoded: string;
  try {
    decoded = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
  const i = decoded.indexOf(":");
  if (i < 0) return null;
  const user = decoded.slice(0, i);
  const password = decoded.slice(i + 1);
  if (user === "admin" && admin && same(password, admin)) return "admin";
  if (user === "viewer" && viewer && same(password, viewer)) return "viewer";
  return null;
}

// A browser attaches Basic logins to requests other sites trigger, so writes
// must come from this dashboard's own pages.
function crossSite(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = req.headers.get("origin");
  if (!origin) return false; // not a browser
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return origin.replace(/^https?:\/\//, "") !== host;
}

// server.js can't see Basic logins on every browser's WebSocket handshake.
async function wsToken(password: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ws:${password}`));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const headers = new Headers(req.headers);
  headers.delete("x-control-key"); // only this file may set it

  if (pathname === WEBHOOK) return NextResponse.next({ request: { headers } });

  const adminPassword = process.env.DASHBOARD_ADMIN_PASSWORD;
  const open = !adminPassword && !process.env.DASHBOARD_VIEWER_PASSWORD;
  if (open && !warned) {
    warned = true;
    console.warn("[auth] No DASHBOARD_ADMIN_PASSWORD or DASHBOARD_VIEWER_PASSWORD: anyone who can reach this can control the robot.");
  }

  const role = open ? "admin" : roleOf(req.headers.get("authorization"));
  if (!role) {
    return new NextResponse("Sign in to continue.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Trading", charset="UTF-8"' },
    });
  }

  const isApi = pathname.startsWith("/api/") || pathname === "/health";
  const read = req.method === "GET" || req.method === "HEAD";

  if (role === "viewer") {
    const allowed =
      read &&
      (pathname === "/status" ||
        pathname === "/favicon.ico" ||
        pathname.startsWith("/_next/static/") ||
        pathname.startsWith("/_next/webpack-hmr") ||
        VIEWER_API.has(pathname));
    if (!allowed) {
      if (isApi || !read) return NextResponse.json({ detail: "View-only login." }, { status: 403 });
      return NextResponse.redirect(new URL("/status", req.url));
    }
  }

  if (!read && crossSite(req)) {
    return NextResponse.json({ detail: "Cross-site request refused." }, { status: 403 });
  }

  headers.delete("authorization"); // the API has no use for the login
  const key = process.env.CONTROL_API_KEY;
  if (role === "admin" && key && pathname.startsWith("/api/")) headers.set("x-control-key", key);
  const res = NextResponse.next({ request: { headers } });

  // Pages only: tell the UI whether to offer controls, and let server.js
  // recognise this browser's live-data sockets.
  if (!isApi && !pathname.startsWith("/_next/")) {
    if (role === "admin") {
      res.cookies.set("role", "admin", { sameSite: "strict", path: "/" });
      if (adminPassword) res.cookies.set("ws_auth", await wsToken(adminPassword), { httpOnly: true, sameSite: "strict", path: "/" });
    } else {
      res.cookies.delete("role");
      res.cookies.delete("ws_auth");
    }
  }
  return res;
}
