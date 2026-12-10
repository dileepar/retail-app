import { ActionForm } from "@/components/action-form";
import { Field, Hidden, Reveal, Textarea } from "@/components/ui";
import { db } from "@/db";
import { contentPages } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { savePage } from "../actions";
export const metadata = { title: "Pages" };
export default async function Content() {
  await requireStaff("content.edit");
  const ps = await db.select().from(contentPages).orderBy(contentPages.title);
  return <><h1 className="mb-4">Pages</h1>{ps.map((p) => <Reveal key={p.slug} label={p.title}><ActionForm action={savePage} submit="Save page"><Hidden slug={p.slug} /><Field label="Title" name="title" defaultValue={p.title} /><Textarea label="Text" name="body" rows={10} defaultValue={p.body} hint="Leave an empty line between paragraphs" /></ActionForm></Reveal>)}
    <Reveal label="Add a page"><ActionForm action={savePage} submit="Add page"><Field label="Title" name="title" /><Field label="Web address" name="slug" /><Textarea label="Text" name="body" rows={10} /></ActionForm></Reveal></>;
}
