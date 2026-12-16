import { Suspense } from "react";
import { VerifyForm } from "./verify-form";

async function VerifyWithToken({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <VerifyForm token={token ?? ""} />;
}

export default function VerifyPage(props: { searchParams: Promise<{ token?: string }> }) {
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-2xl font-bold">შესვლის დადასტურება</h1>
      <p className="mt-2 mb-6 text-sm text-slate-600">დააჭირე ღილაკს, რომ შეხვიდე სამუშაო სივრცეში.</p>
      <Suspense fallback={<p className="text-sm text-slate-500">იტვირთება…</p>}>
        <VerifyWithToken searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
