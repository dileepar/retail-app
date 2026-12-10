import { Back, Bolt, Truck } from "./icons";
const ICON = { truck: Truck, bolt: Bolt, back: Back };
export type Fact = { icon: keyof typeof ICON; title: string; text: string };
export const Facts = ({ facts, row }: { facts: Fact[]; row?: boolean }) => (
  <ul className={row ? "grid gap-x-8 gap-y-4 rounded-3xl bg-white px-6 py-5 md:grid-cols-3 md:px-10" : "space-y-4"}>{facts.map((f) => { const Icon = ICON[f.icon]; return <li key={f.title} className="flex items-center gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft"><Icon className="size-5" /></span><span><span className="block leading-snug font-bold">{f.title}</span><span className="block text-sm leading-snug text-dark">{f.text}</span></span></li>; })}</ul>
);
