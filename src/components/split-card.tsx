/** Form on the left, a yellow panel with helpful links or facts on the right. The panel drops below the form on phones. */
export const SplitCard = ({ title, intro, aside, image, children }: { title: string; intro?: string; aside: React.ReactNode; image: string; children: React.ReactNode }) => (
  <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl bg-white md:grid-cols-[1.15fr_1fr]">
    <div className="p-6 sm:p-10"><h1>{title}</h1>{intro && <p className="mt-3 text-dark">{intro}</p>}<div className="mt-6 stack">{children}</div></div>
    <aside className="relative flex flex-col overflow-hidden bg-brand p-6 sm:p-10 [&_a]:text-ink!">{aside}<img src={`/products/cutouts/${image}.webp`} alt="" className="mt-auto hidden w-full pt-10 drop-shadow-[0_18px_18px_rgb(0_0_0/.3)] md:block" /></aside>
  </div>
);
export const AccountPerks = () => <><h2>What an account gives you</h2><ul className="mt-4 space-y-2">{["All your orders in one place", "Saved delivery addresses", "Returns you can start yourself"].map((x) => <li key={x} className="flex gap-3"><span aria-hidden="true" className="mt-2.5 size-2 shrink-0 rounded-full bg-ink" />{x}</li>)}</ul></>;
