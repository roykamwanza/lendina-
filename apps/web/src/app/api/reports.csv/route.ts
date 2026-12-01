import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { API_URL, TOKEN_COOKIE } from "@/lib/api";

/** Streams the CSV report from the API, adding the signed-in user's token server-side. */
export async function GET(req: NextRequest) {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL("/login", req.url));
  const r = await fetch(`${API_URL}/reports.csv?${req.nextUrl.searchParams.toString()}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!r.ok) return new NextResponse("Couldn't build the report.", { status: r.status });
  return new NextResponse(r.body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": r.headers.get("content-disposition") || 'attachment; filename="lendina-report.csv"' } });
}
