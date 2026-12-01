import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/signup"];

export function middleware(req: NextRequest) {
  const signedIn = Boolean(req.cookies.get("lendina_token")?.value);
  const isPublic = PUBLIC.some((p) => req.nextUrl.pathname.startsWith(p));
  if (!signedIn && !isPublic) {
    const url = new URL("/login", req.url);
    if (req.nextUrl.pathname !== "/") url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  if (signedIn && isPublic) return NextResponse.redirect(new URL("/dashboard", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next|favicon.ico|api/health).*)"] };
