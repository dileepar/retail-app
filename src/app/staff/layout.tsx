import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { requireStaff } from "@/lib/session";
import { can, ROLES, type Permission } from "@/modules/permissions";
import { logout } from "../(shop)/actions";
export const metadata: Metadata = { title: { default: "Staff portal", template: "%s – Staff portal" }, robots: "noindex" };
const NAV: [string, string, Permission | null][] = [["/staff", "Today", null], ["/staff/orders", "Orders", "orders.view"], ["/staff/returns", "Returns", "returns.manage"], ["/staff/refunds", "Refunds", "refund.approve"], ["/staff/support", "Support", "support.manage"], ["/staff/products", "Products", "catalogue.edit"], ["/staff/promotions", "Promotions", "price.edit"], ["/staff/content", "Pages", "content.edit"], ["/staff/stock", "Stock", null], ["/staff/purchasing", "Purchasing", null], ["/staff/finance", "Finance", "finance.manage"], ["/staff/reports", "Reports", "reports.view"], ["/staff/people", "People", "staff.manage"], ["/staff/system", "System", "system.manage"]];
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const u = await requireStaff();
  return (
    <div className="staff md:grid md:min-h-screen md:grid-cols-[13rem_1fr]">
      <header className="bg-lightest p-4">
        <p className="font-bold">Staff portal</p><p className="mb-4 text-dark">{u.name}, {ROLES[u.role ?? ""]?.label}</p>
        <nav aria-label="Staff" className="flex flex-wrap gap-x-5 md:flex-col">{NAV.filter((n) => !n[2] || can(u.role, n[2])).map(([h, l]) => <Link key={h} href={h} className="inline-flex min-h-11 items-center hover:underline">{l}</Link>)}<Link href="/" className="inline-flex min-h-11 items-center hover:underline">View shop</Link></nav>
        <ActionForm action={logout} submit="Sign out" variant="btn-3" />
      </header>
      <main className="min-w-0 max-w-5xl p-4 md:p-8">{children}</main>
    </div>
  );
}
