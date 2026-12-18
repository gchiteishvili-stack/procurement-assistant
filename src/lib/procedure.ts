// პროცედურის შერჩევა და ვადების გამოთვლა „სახელმწიფო შესყიდვების შესახებ“ კანონის
// მიხედვით (კონსოლიდირებული ვერსია 16.09.2026). სუფთა ფუნქციები: მუშაობს
// ბრაუზერშიც და სერვერზეც, ტესტები — procedure.test.ts.

export type OrgType = "gov" | "b2b";
export type Category = "goods" | "services" | "works";

export type PrepareInput = {
  orgType: OrgType;
  category: Category;
  value: number; // სავარაუდო ღირებულება, ₾ დღგ-ს ჩათვლით
  design?: boolean; // საპროექტო მომსახურება
  urgent?: boolean; // გადაუდებელი აუცილებლობა
  exclusive?: boolean; // მიმწოდებლის ექსკლუზიური უფლება
};

export type Step = { when: string; what: string };

export type ProcedurePlan = {
  code: "B2B" | "CNT" | "SMP" | "NAT";
  name: string;
  why: string;
  minDays: number; // მინიმალური ვადა გამოცხადებიდან წინადადებების მიღების დასრულებამდე
  guaranteeRequired: boolean;
  steps: Step[];
  notes: string[];
};

export const CATEGORY_LABEL: Record<Category, string> = {
  goods: "საქონელი",
  services: "მომსახურება",
  works: "სამშენებლო სამუშაო",
};

/** გამარტივებული შესყიდვის ზღვარი (ერთგვაროვანი ობიექტის წლიური ღირებულება) */
export const simplifiedLimit = (c: Category) => (c === "works" ? 20_000 : 10_000);

/** მინიმალური ვადა ელექტრონულ ტენდერზე, კალენდარული დღეები */
export function tenderMinDays(c: Category, value: number): number {
  if (c === "works") return value >= 300_000 ? 20 : 10;
  return value >= 150_000 ? 10 : 7;
}

export const GUARANTEE_THRESHOLD = 200_000;
export const BIDDER_FEE = 100;

const fmt = (n: number) => Math.round(n).toLocaleString("en-US").replace(/,/g, " ");

/** დღევანდელი თარიღი თბილისის დროით, YYYY-MM-DD */
export function todayTbilisi(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(now);
}

/** YYYY-MM-DD + n დღე → YYYY-MM-DD */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** YYYY-MM-DD → DD.MM.YYYY */
export const dmy = (iso: string) => iso.split("-").reverse().join(".");

export function planProcedure(input: PrepareInput, today: string = todayTbilisi()): ProcedurePlan {
  const { orgType, category, value } = input;
  const works = category === "works";
  const limit = simplifiedLimit(category);
  const guaranteeRequired = orgType === "gov" && value >= GUARANTEE_THRESHOLD;
  const t0 = addDays(today, 1);
  const notes: string[] = [];

  if (orgType === "b2b") {
    const days = 5;
    return {
      code: "B2B",
      name: "კერძო შესყიდვა (B2B) ელექტრონულ სისტემაში",
      why: "კანონი კერძო კომპანიას ტენდერს არ ავალდებულებს. სისტემის B2B მოდული უფასოდ გაძლევს ღია კონკურსს და ფასების შედარებას.",
      minDays: 0,
      guaranteeRequired: false,
      steps: [
        { when: dmy(t0), what: "განცხადების გამოქვეყნება B2B მოდულში" },
        { when: dmy(addDays(t0, days)), what: `წინადადებების მიღების დასრულება (რეკომენდებულია მინ. ${days} დღე)` },
        { when: dmy(addDays(t0, days + 5)), what: "შერჩევა და ხელშეკრულება" },
      ],
      notes,
    };
  }

  if (input.urgent || input.exclusive) {
    return {
      code: "SMP",
      name: "გამარტივებული შესყიდვა (საგამონაკლისო საფუძვლით)",
      why: input.exclusive
        ? "ექსკლუზიური უფლება ითვლება მხოლოდ მაშინ, როცა გონივრული ალტერნატივა არ არსებობს; საჭიროა წერილობითი დასაბუთება და, საჭიროების შემთხვევაში, სააგენტოს თანხმობა."
        : "გადაუდებელი აუცილებლობისას შესყიდვა უნდა შემოიფარგლოს პრობლემის მოსაგვარებლად აუცილებელი მოცულობით; საჭიროა დასაბუთება.",
      minDays: 0,
      guaranteeRequired,
      steps: [
        { when: "წინასწარ", what: "საფუძვლის დასაბუთება და, საჭიროებისას, სააგენტოს თანხმობა" },
        { when: dmy(t0), what: "ხელშეკრულების დადება" },
        { when: "5 დღეში", what: "ხელშეკრულების ატვირთვა სისტემაში" },
      ],
      notes,
    };
  }

  if (value < limit) {
    notes.push(
      `ზღვარი ითვლება ერთგვაროვანი ობიექტის წლიურ ღირებულებაზე. თუ წლის განმავლობაში იგივე ${works ? "სამუშაო" : "საქონელი/მომსახურება"} სხვა შესყიდვებითაც გჭირდება, ჯამი გადაამოწმე.`,
    );
    return {
      code: "SMP",
      name: "გამარტივებული შესყიდვა",
      why: `ერთგვაროვანი ${works ? "სამშენებლო სამუშაოს" : "საქონლის/მომსახურების"} წლიური ღირებულება ${fmt(limit)} ₾-ზე ნაკლებია. წინასწარ სავალდებულოა ბაზრის კვლევა.`,
      minDays: 0,
      guaranteeRequired: false,
      steps: [
        { when: "წინასწარ", what: "ბაზრის კვლევა და სავარაუდო ღირებულების დასაბუთება" },
        { when: dmy(t0), what: "ხელშეკრულების დადება" },
        { when: "5 დღეში", what: "ხელშეკრულების ატვირთვა სისტემაში" },
      ],
      notes,
    };
  }

  const days = tenderMinDays(category, value);
  const bidEnd = addDays(t0, days);
  const steps: Step[] = [
    { when: "წინასწარ", what: "ბაზრის კვლევა MRS მოდულში; სავარაუდო ღირებულება არ უნდა აღემატებოდეს მოკვლეული ფასების საშუალოს" },
    { when: "წინასწარ", what: "სატენდერო კომისიის შექმნა და სხდომის ოქმით სატენდერო პირობების დამტკიცება" },
    { when: dmy(t0), what: "ტენდერის გამოცხადება" },
    { when: dmy(bidEnd), what: `წინადადებების მიღების დასრულება ყველაზე ადრე (მინ. ${days} კალენდარული დღე)` },
    { when: `${dmy(addDays(bidEnd, 7))}-მდე`, what: "წინადადებების შეფასება, გამარჯვებულის გამოვლენა" },
    {
      when: "შემდეგ",
      what: `ხელშეკრულების დადება${guaranteeRequired ? `; შესრულების გარანტია სავალდებულოა (≥ ${fmt(GUARANTEE_THRESHOLD)} ₾)` : ""}`,
    },
  ];
  notes.push(`ყოველი პრეტენდენტი იხდის ${BIDDER_FEE} ₾ საფასურს.`);
  notes.push("შეამოწმე, ხომ არ შედის ობიექტი კონსოლიდირებული ტენდერების ნუსხაში.");

  if (input.design) {
    return {
      code: "CNT",
      name: "კონკურსი (CNT) ან ელექტრონული ტენდერი",
      why: "საპროექტო მომსახურება შეიძლება შეისყიდო კონკურსით; რომელ პროცედურას აირჩევ, შემსყიდველის გადაწყვეტილებაა.",
      minDays: days,
      guaranteeRequired,
      steps,
      notes,
    };
  }

  return {
    code: "NAT",
    name: "ელექტრონული ტენდერი (NAT, აუქციონის გარეშე)",
    why: `ღირებულება ${fmt(value)} ₾ ≥ ${fmt(limit)} ₾, ამიტომ ტენდერი სავალდებულოა. 2026 წელს ყველაზე ხშირად NAT ფორმა გამოიყენებოდა; აუქციონით (SPA) — თუ ფასის კლება გინდა.`,
    minDays: days,
    guaranteeRequired,
    steps,
    notes,
  };
}
