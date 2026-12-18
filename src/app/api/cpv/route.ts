import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { searchCpv } from "@/lib/market";

export async function GET(req: NextRequest) {
  if (!(await getCurrentUser())) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ items: await searchCpv(req.nextUrl.searchParams.get("q") ?? "") });
}
