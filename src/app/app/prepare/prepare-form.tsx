"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { createTender, type CreateState } from "../my/actions";
import { CATEGORY_LABEL, planProcedure, type Category, type OrgType } from "@/lib/procedure";
import { MarketCard, type Market } from "../market-card";

const input = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600";
const fmt = (n: number) => Math.round(n).toLocaleString("en-US").replace(/,/g, " ");

export function PrepareForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState<CreateState, FormData>(createTender, {});
  const [orgType, setOrgType] = useState<OrgType>("gov");
  const [category, setCategory] = useState<Category>("goods");
  const [value, setValue] = useState("");
  const [cpv, setCpv] = useState("");
  const [flags, setFlags] = useState({ design: false, urgent: false, exclusive: false });
  const [cpvOptions, setCpvOptions] = useState<{ code: string; name: string; n: number }[]>([]);
  const [market, setMarket] = useState<Market | null | "loading">(null);

  const num = Number(value.replace(/[^\d.]/g, "")) || 0;
  const plan = useMemo(
    () => planProcedure({ orgType, category, value: num, ...flags }, today),
    [orgType, category, num, flags, today],
  );
  const cpvCode = cpv.match(/\d{8}/)?.[0] ?? "";
  const cpvName = cpvOptions.find((o) => o.code === cpvCode)?.name ?? "";

  // CPV ძებნა (კოდი ან დასახელება)
  useEffect(() => {
    const q = cpv.trim();
    if (q.length < 2 || /^\d{8}/.test(q)) return;
    const ctl = new AbortController();
    const h = setTimeout(() => {
      fetch(`/api/cpv?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d) => setCpvOptions(d.items ?? []))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(h);
      ctl.abort();
    };
  }, [cpv]);

  // ბაზრის სურათი არჩეულ CPV კოდზე
  useEffect(() => {
    if (!cpvCode) return;
    const ctl = new AbortController();
    const h = setTimeout(() => {
      setMarket("loading");
      fetch(`/api/market?cpv=${cpvCode}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d) => setMarket(d.market ?? null))
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(h);
      ctl.abort();
    };
  }, [cpvCode]);

  const m = cpvCode && market && market !== "loading" ? market : null;

  return (
    <form action={action} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <label className="block text-sm font-medium">
          შემსყიდველი
          <select name="org_type" value={orgType} onChange={(e) => setOrgType(e.target.value as OrgType)} className={input}>
            <option value="gov">სახელმწიფო ან მუნიციპალური ორგანიზაცია</option>
            <option value="b2b">კერძო კომპანია (B2B შესყიდვა)</option>
          </select>
        </label>
        <label className="mt-4 block text-sm font-medium">
          ორგანიზაციის დასახელება <span className="font-normal text-slate-500">(არასავალდებულო)</span>
          <input name="org_name" className={input} placeholder="მაგ. ქ. ქუთაისის მუნიციპალიტეტის მერია" />
        </label>
        <label className="mt-4 block text-sm font-medium">
          ობიექტის ტიპი
          <select name="category" value={category} onChange={(e) => setCategory(e.target.value as Category)} className={input}>
            {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-4 block text-sm font-medium">
          რას ყიდულობ
          <input name="name" required className={input} placeholder="მაგ. საოფისე ავეჯის შესყიდვა" />
        </label>
        <label className="mt-4 block text-sm font-medium">
          აღწერა და მოთხოვნები
          <textarea
            name="description"
            rows={4}
            className={input}
            placeholder="რაოდენობები, ტექნიკური მახასიათებლები, მიწოდება/მონტაჟი, გარანტია…"
          />
        </label>
        <label className="mt-4 block text-sm font-medium">
          CPV კოდი
          <input
            name="cpv"
            list="cpv-options"
            value={cpv}
            onChange={(e) => setCpv(e.target.value)}
            autoComplete="off"
            className={input}
            placeholder="ჩაწერე კოდი ან სიტყვა, მაგ. 39100000 ან ავეჯი"
          />
          <datalist id="cpv-options">
            {cpvOptions.map((o) => (
              <option key={o.code} value={o.code}>
                {o.name}
              </option>
            ))}
          </datalist>
          <input type="hidden" name="cpv_name" value={cpvName || (m && m.exact ? (m.name ?? "") : "")} />
        </label>
        <label className="mt-4 block text-sm font-medium">
          სავარაუდო ღირებულება, ₾ დღგ-ს ჩათვლით
          <input name="value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={input} placeholder="85000" />
        </label>
        <label className="mt-4 block text-sm font-medium">
          მიწოდების / შესრულების ვადა
          <input name="term" className={input} placeholder="ხელშეკრულების გაფორმებიდან 30 კალენდარული დღე" />
        </label>
        <label className="mt-4 block text-sm font-medium">
          ადგილი
          <input name="place" className={input} placeholder="ქ. ქუთაისი" />
        </label>
        <fieldset className="mt-4 space-y-2 text-sm">
          {(
            [
              ["design", "საპროექტო მომსახურებაა"],
              ["urgent", "გადაუდებელი აუცილებლობაა"],
              ["exclusive", "მიმწოდებელს ექსკლუზიური უფლება აქვს"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2">
              <input
                type="checkbox"
                name={k}
                checked={flags[k]}
                onChange={(e) => setFlags((f) => ({ ...f, [k]: e.target.checked }))}
                className="h-4 w-4"
              />
              {label}
            </label>
          ))}
        </fieldset>
        {state.error && <p className="mt-4 text-sm text-red-700">{state.error}</p>}
        <button
          disabled={pending}
          className="mt-6 w-full rounded-md bg-blue-700 px-4 py-2.5 font-medium text-white hover:bg-blue-800 disabled:opacity-60"
        >
          {pending ? "ინახება…" : "შენახვა და დოკუმენტების მომზადება →"}
        </button>
        <p className="mt-2 text-xs text-slate-500">ტენდერი შეინახება „ჩემს ტენდერებში“, სადაც Claude შეადგენს სატენდერო დოკუმენტაციას.</p>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg bg-blue-900 p-5 text-white">
          <p className="text-xs uppercase tracking-wide text-blue-200">რეკომენდებული პროცედურა</p>
          <p className="mt-1 text-xl font-semibold">{plan.name}</p>
          <p className="mt-2 text-sm text-blue-100">{plan.why}</p>
          {num > 0 && plan.guaranteeRequired && (
            <p className="mt-2 text-sm text-amber-200">ხელშეკრულების შესრულების გარანტია სავალდებულოა (≥ 200 000 ₾).</p>
          )}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">ვადები</h2>
          <ol className="mt-2 divide-y divide-slate-100 text-sm">
            {plan.steps.map((s, i) => (
              <li key={i} className="grid grid-cols-[7.5rem_1fr] gap-3 py-2">
                <span className="font-medium tabular-nums">{s.when}</span>
                <span className="text-slate-700">{s.what}</span>
              </li>
            ))}
          </ol>
          {plan.notes.map((n) => (
            <p key={n} className="mt-2 text-xs text-slate-500">
              {n}
            </p>
          ))}
          <p className="mt-3 text-xs text-slate-500">
            წყარო: „სახელმწიფო შესყიდვების შესახებ“ კანონი, კონსოლიდირებული ვერსია 16.09.2026. ეს იურიდიული კონსულტაცია არ არის.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">რას ელოდო ბაზარზე</h2>
          {!cpvCode ? (
            <p className="mt-2 text-sm text-slate-500">მიუთითე CPV კოდი: ნახავ, რამდენი მონაწილე ჩანს, ვინ იგებს და რა ეკონომიაა მოსალოდნელი.</p>
          ) : market === "loading" ? (
            <p className="mt-2 text-sm text-slate-500">იტვირთება…</p>
          ) : m ? (
            <>
              <MarketCard m={m} />
              {m.median_savings != null && num > 0 && (
                <p className="mt-3 text-sm text-slate-700">
                  მედიანური ეკონომიით მოსალოდნელი საბოლოო ფასი: <strong>{fmt(num * (1 - m.median_savings))} ₾</strong>.
                  {m.single_share != null && m.single_share > 0.5 && " ამ ბაზარზე ხშირად მხოლოდ ერთი მონაწილეა: მოთხოვნები ზედმეტად არ შეზღუდო."}
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-500">ამ CPV კოდზე ბოლო წლებში მონაცემი ვერ მოიძებნა; სცადე უფრო ზოგადი კოდი.</p>
          )}
        </div>
      </div>
    </form>
  );
}
