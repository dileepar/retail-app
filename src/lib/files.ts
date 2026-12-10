import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fail } from "./core";

const root = path.join(/* turbopackIgnore: true */ process.cwd(), "storage");
const kinds: [string, string, (b: Buffer) => boolean][] = [
  ["jpg", "image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["png", "image/png", (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
  ["webp", "image/webp", (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"],
];
/** Accepts photos only, judged by their actual bytes. SVG is refused because it can carry scripts. */
export async function savePhoto(f: FormDataEntryValue | null, folder: "products" | "returns") {
  if (!(f instanceof File) || !f.size) return null;
  if (f.size > 5e6) return fail("Photo is over 5 MB. Choose a smaller one");
  const b = Buffer.from(await f.arrayBuffer()), k = kinds.find((x) => x[2](b));
  if (!k) return fail("Photo must be a JPG, PNG or WebP file");
  const name = `${crypto.randomUUID()}.${k[0]}`;
  await mkdir(path.join(root, folder), { recursive: true });
  await writeFile(path.join(root, folder, name), b);
  return { name, mime: k[1] };
}
export async function readPhoto(folder: "products" | "returns", name: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(name)) return null;
  try { return { body: new Uint8Array(await readFile(path.join(root, folder, name))), mime: kinds.find((k) => name.endsWith(k[0]))![1] }; } catch { return null; }
}
