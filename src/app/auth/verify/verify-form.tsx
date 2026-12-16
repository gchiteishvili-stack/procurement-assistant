"use client";

import Link from "next/link";
import { useActionState } from "react";
import { verifyLogin, type VerifyState } from "../../actions";

// ბმული ღილაკზე დაჭერით დასტურდება (POST), რომ ფოსტის სკანერებმა ერთჯერადი ბმული არ „დახარჯონ“.
export function VerifyForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(verifyLogin, { status: "idle" });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.status === "error" && (
        <p className="text-sm text-red-700">
          {state.message}{" "}
          <Link href="/login" className="underline">
            ახალი ბმული
          </Link>
        </p>
      )}
      <button
        type="submit"
        disabled={pending || !token}
        className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-white font-medium hover:bg-blue-800 disabled:opacity-60"
      >
        {pending ? "მოწმდება…" : "შესვლის დადასტურება"}
      </button>
    </form>
  );
}
