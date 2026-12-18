"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  createMyTender,
  deleteMyTender,
  deleteQuestion,
  getMyTender,
  saveDoc,
  updateAnswer,
  updateMyTender,
  type Bid,
} from "@/lib/my-tenders";
import { planProcedure, type Category, type OrgType } from "@/lib/procedure";
import { isDocKind, STAGES } from "@/lib/stages";

async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

const str = (v: FormDataEntryValue | null, max = 2000) => {
  const s = typeof v === "string" ? v.trim().slice(0, max) : "";
  return s || null;
};

export type CreateState = { error?: string };

export async function createTender(_prev: CreateState, form: FormData): Promise<CreateState> {
  const user = await requireUser();
  const name = str(form.get("name"), 300);
  if (!name) return { error: "მიუთითე, რას ყიდულობ." };
  const orgType: OrgType = form.get("org_type") === "b2b" ? "b2b" : "gov";
  const catRaw = String(form.get("category") ?? "");
  const category: Category = catRaw === "services" || catRaw === "works" ? catRaw : "goods";
  const valueRaw = String(form.get("value") ?? "").replace(/[^\d.]/g, "");
  const value = valueRaw ? Number(valueRaw) : null;
  if (value !== null && (!Number.isFinite(value) || value > 1e13)) return { error: "ღირებულება არასწორია." };
  const flags = {
    design: form.get("design") === "on",
    urgent: form.get("urgent") === "on",
    exclusive: form.get("exclusive") === "on",
  };
  const plan = planProcedure({ orgType, category, value: value ?? 0, ...flags });
  const cpvCode = String(form.get("cpv") ?? "").match(/\d{8}/)?.[0] ?? null;

  const id = await createMyTender(user.id, {
    name,
    org_type: orgType,
    org_name: str(form.get("org_name"), 300),
    category,
    description: str(form.get("description"), 20000),
    cpv_code: cpvCode,
    cpv_name: cpvCode ? str(form.get("cpv_name"), 300) : null,
    estimated_value: value,
    delivery_term: str(form.get("term"), 500),
    place: str(form.get("place"), 300),
    flags,
    procedure_code: plan.code,
    procedure_name: plan.name,
    min_days: plan.minDays,
  });
  redirect(`/app/my/${id}`);
}

export type Patch = {
  stage?: number;
  checklist?: Record<string, boolean>;
  fields?: Record<string, string>;
  bids?: Bid[];
};

/** ეტაპის, ჩეკლისტის, ველების და წინადადებების შენახვა (ავტომატური შენახვა სამუშაო სივრციდან) */
export async function patchTender(id: string, p: Patch): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const clean: Patch = {};
  if (typeof p.stage === "number" && Number.isInteger(p.stage) && p.stage >= 0 && p.stage < STAGES.length)
    clean.stage = p.stage;
  if (p.checklist && typeof p.checklist === "object")
    clean.checklist = Object.fromEntries(
      Object.entries(p.checklist)
        .filter(([k]) => /^[a-z]+\d{1,2}$/.test(k))
        .map(([k, v]) => [k, Boolean(v)]),
    );
  if (p.fields && typeof p.fields === "object")
    clean.fields = Object.fromEntries(
      Object.entries(p.fields)
        .filter(([k]) => /^[A-Za-z]{1,20}$/.test(k))
        .map(([k, v]) => [k, String(v ?? "").slice(0, 300)]),
    );
  if (Array.isArray(p.bids))
    clean.bids = p.bids.slice(0, 100).map((b) => ({
      name: String(b?.name ?? "").slice(0, 300),
      price: String(b?.price ?? "").replace(/[^\d.]/g, "").slice(0, 20),
      note: String(b?.note ?? "").slice(0, 2000),
    }));
  return { ok: await updateMyTender(user.id, id, clean) };
}

export async function saveDocText(id: string, kind: string, content: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (!isDocKind(kind)) return { ok: false };
  const t = await getMyTender(user.id, id);
  if (!t) return { ok: false };
  await saveDoc(t.id, kind, String(content).slice(0, 200_000));
  return { ok: true };
}

export async function saveAnswer(questionId: string, answer: string) {
  const user = await requireUser();
  await updateAnswer(user.id, questionId, String(answer).slice(0, 20_000));
  return { ok: true };
}

export async function removeQuestion(questionId: string) {
  const user = await requireUser();
  await deleteQuestion(user.id, questionId);
  return { ok: true };
}

export async function removeTender(id: string) {
  const user = await requireUser();
  await deleteMyTender(user.id, id);
  redirect("/app/my");
}
