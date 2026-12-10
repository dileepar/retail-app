import Link from "next/link";
export default function NotFound() {
  return <main className="mx-auto max-w-xl p-8 stack"><h1>We can’t find that page</h1><p>The address may be wrong, or you may not have access to it.</p><Link className="btn" href="/">Go to the shop</Link></main>;
}
