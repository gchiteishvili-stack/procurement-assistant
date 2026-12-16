import { connection } from "next/server";
import { query } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    const [row] = await query<{ ok: number }>("SELECT 1 AS ok");
    return Response.json({ status: "ok", db: row.ok === 1 });
  } catch (err) {
    console.error("[health]", err);
    return Response.json({ status: "error", db: false }, { status: 503 });
  }
}
