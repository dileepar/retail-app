import Link from "next/link";
import { Table } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { stockReport } from "@/modules/finance";
export const metadata = { title: "Stock" };
export default async function Stock({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireStaff();
  const low = (await searchParams).view === "low", rows = (await stockReport()).filter((r) => !low || r.available <= r.reorder);
  return <><h1 className="mb-4">{low ? "Low stock" : "Stock"}</h1><p className="mb-4"><Link href={low ? "/staff/stock" : "/staff/stock?view=low"}>{low ? "Show all stock" : "Show low stock only"}</Link></p>
    <Table caption="Stock" head={["SKU", "Item", "Available", "On hand", "Reserved", "Quarantined", "Incoming"]} rows={rows.map((r) => [<Link key="l" href={`/staff/stock/${r.id}`}>{r.sku}</Link>, <>{r.name}{r.available <= r.reorder && <strong className="block text-warning">• Low</strong>}</>, <strong key="a">{r.available}</strong>, r.onHand, r.reserved, r.quarantined, r.incoming])} /></>;
}
