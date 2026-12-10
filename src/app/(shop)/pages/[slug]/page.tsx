import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Sheet } from "@/components/ui";
import { db } from "@/db";
import { contentPages } from "@/db/schema";
type P = { params: Promise<{ slug: string }> };
const load = async (p: P["params"]) => (await db.select().from(contentPages).where(eq(contentPages.slug, (await p).slug)))[0];
export async function generateMetadata({ params }: P) { return { title: (await load(params))?.title }; }
export default async function Page({ params }: P) { const p = await load(params); if (!p) notFound(); return <Sheet><article className="max-w-prose stack"><h1>{p.title}</h1>{p.body.split(/\n\s*\n/).map((x, i) => <p key={i}>{x}</p>)}</article></Sheet>; }
