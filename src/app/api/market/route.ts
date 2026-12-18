import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { cpvMarket } from "@/lib/market";

export async function GET(req: NextRequest) {
  if (!(await getCurrentUser())) return Response.json({ error: "unauthorized" }, { status: 401 });
  const market = await cpvMarket(req.nextUrl.searchParams.get("cpv"));
  return Response.json({ market });
}
