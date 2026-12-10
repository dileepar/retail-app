"use client";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="mx-auto max-w-xl p-8 stack"><h1>Something went wrong</h1><p>Nothing was lost. Try again, and contact us if it keeps happening{error.digest ? ` (reference ${error.digest})` : ""}.</p><button className="btn" onClick={reset}>Try again</button></main>;
}
