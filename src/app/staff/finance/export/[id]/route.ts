import { eq } from "drizzle-orm";
import { db } from "@/db";
import { exportBatches } from "@/db/schema";
import { getSession } from "@/lib/session";
import { can } from "@/modules/permissions";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession();
  if (!s?.ready || s.user.kind !== "staff" || !can(s.user.role, "finance.manage") || !/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const [b] = await db.select().from(exportBatches).where(eq(exportBatches.id, id));
  return b ? new Response(b.csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="accounting-${id.slice(0, 8)}.csv"`, "cache-control": "no-store" } }) : new Response(null, { status: 404 });
}
