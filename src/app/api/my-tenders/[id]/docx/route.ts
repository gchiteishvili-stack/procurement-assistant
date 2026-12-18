import type { NextRequest } from "next/server";
import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { getCurrentUser } from "@/lib/auth";
import { getDocs, getMyTender } from "@/lib/my-tenders";
import { DOCS, isDocKind } from "@/lib/stages";

const FONT = "Sylfaen"; // ქართული შრიფტი, რომელიც Windows-ზე და Word-ში ყოველთვის არის

// პუნქტის სათაური: „1.1 შესყიდვის ობიექტის…“, „2.2.1 …“, „1. …“
const isHeading = (l: string) => /^\d+(\.\d+)*\.?\s+\S/.test(l) && l.length < 140;

function buildDocx(title: string, text: string) {
  const paragraphs = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [new TextRun({ text: title, font: FONT, size: 28, bold: true })],
    }),
    ...text.split(/\r?\n/).map(
      (line) =>
        new Paragraph({
          spacing: { after: 100 },
          children: [new TextRun({ text: line, font: FONT, size: 22, bold: isHeading(line.trim()) })],
        }),
    ),
  ];
  return new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{ properties: {}, children: paragraphs }],
  });
}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/my-tenders/[id]/docx">) {
  const user = await getCurrentUser();
  if (!user) return new Response("არ ხარ შესული", { status: 401 });
  const { id } = await ctx.params;
  const t = await getMyTender(user.id, id);
  if (!t) return new Response("ტენდერი ვერ მოიძებნა", { status: 404 });
  const kind = req.nextUrl.searchParams.get("kind") ?? "";
  if (!isDocKind(kind)) return new Response("უცნობი დოკუმენტი", { status: 400 });
  const doc = (await getDocs(t.id)).find((d) => d.kind === kind);
  if (!doc?.content.trim()) return new Response("დოკუმენტი ჯერ ცარიელია", { status: 404 });

  const buf = await Packer.toBuffer(buildDocx(`${DOCS[kind].title} — ${t.name}`, doc.content));
  const ascii = `${kind}_${t.fields?.reg?.replace(/[^\w-]/g, "") || t.id}.docx`;
  const utf = encodeURIComponent(`${DOCS[kind].title} — ${t.name}`.slice(0, 120) + ".docx");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${utf}`,
      "Cache-Control": "no-store",
    },
  });
}
