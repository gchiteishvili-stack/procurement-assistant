import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { todayTbilisi } from "@/lib/procedure";
import { PrepareForm } from "./prepare-form";

export const metadata = { title: "ტენდერის მომზადება — შესყიდვების ასისტენტი" };

async function Prepare() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <PrepareForm today={todayTbilisi()} />;
}

export default function PreparePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/app" className="text-sm text-blue-700 hover:underline">← სამუშაო სივრცე</Link>
      <h1 className="mt-2 text-2xl font-bold">ტენდერის მომზადება</h1>
      <p className="mt-1 text-sm text-slate-600">
        შეავსე, რას ყიდულობ: მიიღებ პროცედურას, ვადებს და ბაზრის სურათს. შენახვის შემდეგ Claude შეადგენს სატენდერო დოკუმენტაციას.
      </p>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">იტვირთება…</p>}>
        <Prepare />
      </Suspense>
    </div>
  );
}
