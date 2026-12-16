import Link from "next/link";

const features = [
  { title: "ტენდერის მომზადება", text: "პროცედურის შერჩევა, ვადების გამოთვლა და სატენდერო დოკუმენტაციის პროექტი კანონის მიხედვით." },
  { title: "ჩემი ტენდერები", text: "ტენდერის 8 ეტაპის მართვა გამოცხადებიდან ხელშეკრულებამდე, AI დოკუმენტებით." },
  { title: "ბაზრის ანალიტიკა", text: "ფასები, მიმწოდებლები და კონკურენცია წარსული შესყიდვების მიხედვით." },
  { title: "ღია ტენდერები", text: "მიმდინარე ტენდერები AI-შეჯამებით — ნახე, როგორ ამზადებენ სხვები." },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-14">
      <h1 className="text-3xl font-bold leading-tight">AI-დამხმარე სახელმწიფო შესყიდვების სპეციალისტისთვის</h1>
      <p className="mt-4 max-w-2xl text-slate-600">
        მოამზადე ტენდერი სწრაფად და შეცდომების გარეშე: პროცედურა, ვადები, დოკუმენტაცია და ბაზრის კვლევა ერთ სივრცეში.
      </p>
      <Link
        href="/login"
        className="mt-8 inline-block rounded-md bg-blue-700 px-5 py-2.5 text-white font-medium hover:bg-blue-800"
      >
        შესვლა ელფოსტით
      </Link>
      <div className="mt-14 grid gap-4 sm:grid-cols-2">
        {features.map((f) => (
          <div key={f.title} className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">{f.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{f.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
