import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attachments } from "@/db/schema";
import { readPhoto } from "@/lib/files";
import { getSession } from "@/lib/session";
import { can } from "@/modules/permissions";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession(), none = new Response(null, { status: 404 });
  if (!s?.ready || s.user.kind !== "staff" || !can(s.user.role, "returns.manage") || !/^[0-9a-f-]{36}$/.test(id)) return none;
  const [a] = await db.select().from(attachments).where(eq(attachments.id, id));
  const p = a && (await readPhoto("returns", a.file));
  return p ? new Response(p.body, { headers: { "content-type": p.mime, "cache-control": "private, no-store" } }) : none;
}
