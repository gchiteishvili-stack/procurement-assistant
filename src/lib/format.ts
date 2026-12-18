const TZ = "Asia/Tbilisi";

export function fmtMoney(v: string | number | null | undefined, currency: string | null = "GEL"): string {
  if (v === null || v === undefined || v === "") return "—";
  const s = Number(v)
    .toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    .replace(/,/g, " ");
  return `${s} ${!currency || currency === "GEL" ? "₾" : currency}`;
}

export function fmtDate(v: Date | string | null | undefined, withTime = false): string {
  if (!v) return "—";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  }).formatToParts(new Date(v));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}.${p("month")}.${p("year")}${withTime ? ` ${p("hour")}:${p("minute")}` : ""}`;
}

export function fmtInt(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return Number(v).toLocaleString("en-US").replace(/,/g, " ");
}
