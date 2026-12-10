export const PERMISSIONS = ["catalogue.edit", "price.edit", "content.edit", "stock.adjust", "stock.receive", "purchasing.edit", "purchasing.approve", "orders.view", "orders.cancel", "orders.hold", "orders.fulfil", "refund.request", "refund.approve", "returns.manage", "support.manage", "finance.manage", "reports.view", "staff.manage", "system.manage"] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const ROLES: Record<string, { label: string; perms: readonly Permission[] }> = {
  admin: { label: "Administrator", perms: PERMISSIONS },
  merchandiser: { label: "Merchandiser", perms: ["catalogue.edit", "price.edit", "content.edit", "reports.view"] },
  warehouse: { label: "Warehouse", perms: ["orders.view", "orders.fulfil", "stock.adjust", "stock.receive", "returns.manage"] },
  buyer: { label: "Buyer", perms: ["purchasing.edit", "reports.view"] },
  support: { label: "Customer support", perms: ["orders.view", "orders.cancel", "orders.hold", "refund.request", "returns.manage", "support.manage"] },
  finance: { label: "Finance", perms: ["orders.view", "refund.request", "refund.approve", "purchasing.approve", "finance.manage", "reports.view"] },
};
export const can = (role: string | null | undefined, p: Permission) => !!role && !!ROLES[role]?.perms.includes(p);
