import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { logout } from "../actions";

const sections = [
  { title: "ტენდერის მომზადება", stage: "ეტაპი 3" },
  { title: "ჩემი ტენდერები", stage: "ეტაპი 3" },
  { title: "ბაზრის ანალიტიკა", stage: "ეტაპი 4" },
  { title: "ღია ტენდერები", stage: "ეტაპი 4" },
];

async function Workspace() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">სამუშაო სივრცე</h1>
          <p className="mt-1 text-sm text-slate-600">
            {user.email === "owner@local" ? "მფლობელი" : user.email} · გეგმა: {user.plan === "free" ? "უფასო" : user.plan}
          </p>
        </div>
        <form action={logout}>
          <button className="text-sm text-slate-600 hover:text-slate-900 underline">გასვლა</button>
        </form>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {sections.map((s) => (
          <div key={s.title} className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">{s.title}</h2>
            <p className="mt-2 text-xs text-slate-500">მზადდება · {s.stage}</p>
          </div>
        ))}
      </div>
    </>
  );
}

export default function AppPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Suspense fallback={<p className="text-sm text-slate-500">იტვირთება…</p>}>
        <Workspace />
      </Suspense>
    </div>
  );
}
