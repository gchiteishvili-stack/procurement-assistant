import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { pickCpvAI } from "@/lib/ai";
import { cpvCandidates } from "@/lib/market";

/** CPV კოდის შეთავაზება შესყიდვის დასახელებიდან და აღწერიდან */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { name?: string; description?: string };
  const name = String(body.name ?? "").slice(0, 300);
  const description = String(body.description ?? "").slice(0, 3000);
  const candidates = await cpvCandidates(name, description);
  const picks = await pickCpvAI(name, description, candidates, user.id);
  const byCode = new Map(candidates.map((c) => [c.code, c]));
  const items = picks?.length
    ? picks.map((p) => ({ ...byCode.get(p.code)!, reason: p.reason }))
    : candidates.slice(0, 5).map((c) => ({
        ...c,
        reason: c.similar ? `ასე გამოცხადდა ${c.similar} მსგავსი ტენდერი` : "დასახელება ემთხვევა",
      }));
  return Response.json({ items, ai: Boolean(picks?.length) });
}
