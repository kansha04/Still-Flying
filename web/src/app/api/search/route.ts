import { NextRequest, NextResponse } from "next/server";
import { searchDirectAirframes } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  if (q.trim().length < 2) {
    return NextResponse.json({ hits: [] });
  }
  try {
    const hits = await searchDirectAirframes(q, 8);
    return NextResponse.json({ hits });
  } catch {
    return NextResponse.json({ hits: [] }, { status: 500 });
  }
}
