"use client";

import { useActionState } from "react";
import { requestLoginLink, type LoginState } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLoginLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="rounded-md bg-green-50 border border-green-200 p-4 text-sm">
        შესვლის ბმული გაიგზავნა მისამართზე <b>{state.email}</b>. შეამოწმე ფოსტა (სპამის საქაღალდეც). ბმული მოქმედებს 20 წუთი.
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm font-medium">ელფოსტა</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state.email}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-600"
          placeholder="name@example.ge"
        />
      </label>
      {state.status === "error" && <p className="text-sm text-red-700">{state.message}</p>}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-white font-medium hover:bg-blue-800 disabled:opacity-60"
      >
        {pending ? "იგზავნება…" : "შესვლის ბმულის მიღება"}
      </button>
    </form>
  );
}
