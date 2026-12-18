"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { destroySession, loginWithPassword } from "@/lib/auth";

export type LoginState = { status: "idle" | "error"; message?: string };

const messages = {
  wrong: "პაროლი არასწორია.",
  locked: "ძალიან ბევრი არასწორი მცდელობა. სცადე 15 წუთში.",
  not_configured: "პაროლი ჯერ არ არის დაყენებული: Railway-ში web სერვისს დაამატე ცვლადი APP_PASSWORD.",
} as const;

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const password = String(form.get("password") ?? "");
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const result = await loginWithPassword(password, ip, h.get("user-agent"));
  if (result !== "ok") return { status: "error", message: messages[result] };
  redirect("/app");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
