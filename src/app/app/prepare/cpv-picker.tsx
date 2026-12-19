"use client";

import { useEffect, useRef, useState } from "react";

type Option = { code: string; name: string; n: number };
type Suggestion = Option & { reason: string };

const input = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600";

/**
 * CPV კოდის არჩევა: ძებნა კოდით ან სიტყვით (ჩამოსაშლელი სია) და შეთავაზება
 * შესყიდვის დასახელებიდან/აღწერიდან.
 */
export function CpvPicker({
  value,
  onChange,
  name,
  description,
}: {
  value: Option | null;
  onChange: (o: Option | null) => void;
  name: string;
  description: string;
}) {
  const [q, setQ] = useState(value ? `${value.code} ${value.name}` : "");
  const [options, setOptions] = useState<Option[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [suggestState, setSuggestState] = useState<"idle" | "loading" | "empty">("idle");
  const [aiUsed, setAiUsed] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // ძებნა აკრეფისას
  useEffect(() => {
    const s = q.trim();
    if (!open || s.length < 2 || (value && s === `${value.code} ${value.name}`)) return;
    const ctl = new AbortController();
    const h = setTimeout(() => {
      fetch(`/api/cpv?q=${encodeURIComponent(s)}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d) => {
          setOptions(d.items ?? []);
          setActive(0);
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(h);
      ctl.abort();
    };
  }, [q, open, value]);

  // სიის დახურვა გარეთ დაჭერისას
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const choose = (o: Option) => {
    onChange(o);
    setQ(`${o.code} ${o.name}`);
    setOpen(false);
  };

  async function suggest() {
    setSuggestState("loading");
    setSuggestions(null);
    try {
      const r = await fetch("/api/cpv/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      const d = await r.json();
      setSuggestions(d.items ?? []);
      setAiUsed(Boolean(d.ai));
      setSuggestState(d.items?.length ? "idle" : "empty");
    } catch {
      setSuggestState("empty");
    }
  }

  const listOpen = open && options.length > 0 && q.trim().length >= 2;

  return (
    <div ref={box} className="mt-4">
      <div className="flex items-end justify-between gap-2">
        <label htmlFor="cpv-q" className="text-sm font-medium">
          CPV კოდი
        </label>
        <button
          type="button"
          onClick={suggest}
          disabled={!name.trim() || suggestState === "loading"}
          className="text-sm text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline"
          title={name.trim() ? "" : "ჯერ ჩაწერე, რას ყიდულობ"}
        >
          {suggestState === "loading" ? "ვეძებ…" : "✨ კოდის შეთავაზება"}
        </button>
      </div>
      <div className="relative">
        <input
          id="cpv-q"
          role="combobox"
          aria-expanded={listOpen}
          aria-controls="cpv-list"
          aria-autocomplete="list"
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            const code = e.target.value.match(/^\s*(\d{8})/)?.[1];
            onChange(code ? { code, name: value?.code === code ? value.name : "", n: 0 } : null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!listOpen) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, options.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(options[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          className={input}
          placeholder="ჩაწერე კოდი ან სიტყვა: 39100000, ავეჯი, საწვავი, რემონტი…"
        />
        {listOpen && (
          <ul
            id="cpv-list"
            role="listbox"
            className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-slate-200 bg-white text-sm shadow-lg"
          >
            {options.map((o, i) => (
              <li
                key={o.code}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(o);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer justify-between gap-3 px-3 py-2 ${i === active ? "bg-blue-50" : ""}`}
              >
                <span>
                  <span className="font-medium tabular-nums">{o.code}</span> {o.name}
                </span>
                <span className="whitespace-nowrap text-xs text-slate-500">{o.n.toLocaleString("en-US").replace(/,/g, " ")} ტენდ.</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {suggestState === "empty" && (
        <p className="mt-2 text-xs text-slate-500">შესაფერისი კოდი ვერ ვიპოვე; დააზუსტე დასახელება ან მოძებნე სიტყვით.</p>
      )}
      {suggestions && suggestions.length > 0 && (
        <div className="mt-2 rounded-md border border-blue-100 bg-blue-50/50 p-2">
          <p className="px-1 text-xs text-slate-500">
            შეთავაზება {aiUsed ? "(Claude-მა შეარჩია არქივის კოდებიდან)" : "(არქივის მსგავსი ტენდერების მიხედვით)"} — დააჭირე ასარჩევად:
          </p>
          <ul className="mt-1 space-y-1">
            {suggestions.map((s) => (
              <li key={s.code}>
                <button
                  type="button"
                  onClick={() => choose(s)}
                  className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-white ${value?.code === s.code ? "bg-white ring-1 ring-blue-300" : ""}`}
                >
                  <span className="font-medium tabular-nums">{s.code}</span> {s.name}
                  <span className="block text-xs text-slate-500">{s.reason}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
