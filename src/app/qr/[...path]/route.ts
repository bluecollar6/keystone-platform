import { NextResponse } from "next/server";

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const site = process.env.CONVEX_SITE_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL?.replace(".convex.cloud", ".convex.site");
  if (!site) return new Response("QR service is not configured", { status: 503 });
  const { path } = await params;
  return NextResponse.redirect(new URL(`/qr/${path.map(encodeURIComponent).join("/")}`, site), 302);
}
