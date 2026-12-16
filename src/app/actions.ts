"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appUrl, consumeLoginToken, createLoginToken, destroySession, normalizeEmail } from "@/lib/auth";
import { sendMail } from "@/lib/mail";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string; email?: string };

export async function requestLoginLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = normalizeEmail(String(form.get("email") ?? ""));
  if (!email) return { status: "error", message: "შეიყვანე სწორი ელფოსტის მისამართი." };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const token = await createLoginToken(email, ip);
  if (!token) {
    return { status: "error", message: "ბოლო ერთ საათში ძალიან ბევრი ბმული მოითხოვე. სცადე მოგვიანებით." };
  }

  const link = `${appUrl()}/auth/verify?token=${encodeURIComponent(token)}`;
  try {
    await sendMail({
      to: email,
      subject: "შესვლის ბმული — შესყიდვების ასისტენტი",
      text: `შესასვლელად გახსენი ბმული (მოქმედებს 20 წუთი):\n${link}\n\nთუ ეს შენ არ მოგითხოვია, უბრალოდ უგულებელყავი წერილი.`,
      html: `<p>შესასვლელად დააჭირე ღილაკს (ბმული მოქმედებს 20 წუთი):</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#fff;border-radius:6px;text-decoration:none">შესვლა</a></p>
<p style="color:#666;font-size:13px">თუ ეს შენ არ მოგითხოვია, უბრალოდ უგულებელყავი წერილი.</p>`,
    });
  } catch (err) {
    console.error("[mail] გაგზავნა ვერ მოხერხდა", err);
    return { status: "error", message: "წერილის გაგზავნა ვერ მოხერხდა. სცადე ცოტა ხანში." };
  }
  return { status: "sent", email };
}

export type VerifyState = { status: "idle" | "error"; message?: string };

export async function verifyLogin(_prev: VerifyState, form: FormData): Promise<VerifyState> {
  const token = String(form.get("token") ?? "");
  const ua = (await headers()).get("user-agent");
  const ok = token ? await consumeLoginToken(token, ua) : false;
  if (!ok) return { status: "error", message: "ბმული ვადაგასულია ან უკვე გამოყენებულია. მოითხოვე ახალი." };
  redirect("/app");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
