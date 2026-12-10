import { readPhoto } from "@/lib/files";
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const p = await readPhoto("products", (await params).file);
  return p ? new Response(p.body, { headers: { "content-type": p.mime, "cache-control": "public, max-age=31536000, immutable" } }) : new Response(null, { status: 404 });
}
