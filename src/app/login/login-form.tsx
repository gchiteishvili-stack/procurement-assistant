"use client";

import { useActionState } from "react";
import { login, type LoginState } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { status: "idle" });

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm font-medium">პაროლი</span>
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-600"
        />
      </label>
      {state.status === "error" && <p className="text-sm text-red-700">{state.message}</p>}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-white font-medium hover:bg-blue-800 disabled:opacity-60"
      >
        {pending ? "მოწმდება…" : "შესვლა"}
      </button>
    </form>
  );
}
