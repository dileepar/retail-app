import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, pgSequence, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

// Money is always stored as integer minor units (cents). Never use floats.
const id = () => uuid().primaryKey().defaultRandom();
const ts = () => timestamp({ withTimezone: true });
const created = () => ts().notNull().defaultNow();
const money = () => bigint({ mode: "number" });

export const orderSeq = pgSequence("order_seq", { startWith: 1001 });
export const poSeq = pgSequence("po_seq", { startWith: 101 });

// ---------- Identity ----------
export const users = pgTable("users", {
  id: id(), email: text().notNull().unique(), name: text().notNull(), passwordHash: text().notNull(),
  kind: text({ enum: ["customer", "staff"] }).notNull().default("customer"), role: text(),
  totpSecret: text(), totpEnabled: boolean().notNull().default(false), totpLastStep: bigint({ mode: "number" }),
  active: boolean().notNull().default(true), marketingOptIn: boolean().notNull().default(false), createdAt: created(),
});
export const sessions = pgTable("sessions", {
  id: text().primaryKey(), userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  mfaPassed: boolean().notNull().default(false), expiresAt: ts().notNull(),
});
export const passwordResets = pgTable("password_resets", {
  tokenHash: text().primaryKey(), userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }), expiresAt: ts().notNull(), usedAt: ts(),
});
export const rateLimits = pgTable("rate_limits", { key: text().primaryKey(), count: integer().notNull(), resetAt: ts().notNull() });
export const addresses = pgTable("addresses", {
  id: id(), userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }), data: jsonb().$type<Address>().notNull(), createdAt: created(),
});
export type Address = { name: string; phone: string; line1: string; line2?: string; city: string; region?: string; postcode: string; country: string };

// ---------- Catalogue and pricing ----------
export const categories = pgTable("categories", { id: id(), slug: text().notNull().unique(), name: text().notNull() });
export const taxCategories = pgTable("tax_categories", { id: id(), name: text().notNull().unique(), rateBps: integer().notNull() });
export const products = pgTable("products", {
  id: id(), slug: text().notNull().unique(), name: text().notNull(), brand: text().notNull().default(""), description: text().notNull().default(""),
  status: text({ enum: ["draft", "published", "archived"] }).notNull().default("draft"), image: text(),
  categoryId: uuid().references(() => categories.id), taxCategoryId: uuid().notNull().references(() => taxCategories.id), createdAt: created(),
});
export const variants = pgTable("variants", {
  id: id(), productId: uuid().notNull().references(() => products.id), sku: text().notNull().unique(), name: text().notNull(),
  weightGrams: integer().notNull().default(0), reorderPoint: integer().notNull().default(5), avgCost: money().notNull().default(0), active: boolean().notNull().default(true),
}, (t) => [index().on(t.productId)]);
export const prices = pgTable("prices", {
  id: id(), variantId: uuid().notNull().references(() => variants.id), amount: money().notNull(), effectiveFrom: ts().notNull().defaultNow(), createdAt: created(),
}, (t) => [index().on(t.variantId, t.effectiveFrom), check("price_positive", sql`${t.amount} >= 0`)]);
export const promotions = pgTable("promotions", {
  id: id(), name: text().notNull(), code: text().unique(), type: text({ enum: ["percent", "fixed"] }).notNull(), value: integer().notNull(),
  categoryId: uuid().references(() => categories.id), minSubtotal: money().notNull().default(0),
  startsAt: ts().notNull(), endsAt: ts(), usageLimit: integer(), usedCount: integer().notNull().default(0), active: boolean().notNull().default(true),
});
export const contentPages = pgTable("content_pages", { slug: text().primaryKey(), title: text().notNull(), body: text().notNull() });
export const deliveryMethods = pgTable("delivery_methods", {
  id: id(), name: text().notNull().unique(), description: text().notNull(), price: money().notNull(), freeOver: money(), active: boolean().notNull().default(true),
});

// ---------- Inventory ----------
export const locations = pgTable("locations", { id: id(), code: text().notNull().unique(), name: text().notNull() });
export const stockLevels = pgTable("stock_levels", {
  variantId: uuid().notNull().references(() => variants.id), locationId: uuid().notNull().references(() => locations.id),
  onHand: integer().notNull().default(0), reserved: integer().notNull().default(0), quarantined: integer().notNull().default(0),
}, (t) => [primaryKey({ columns: [t.variantId, t.locationId] }), check("stock_valid", sql`${t.reserved} >= 0 and ${t.onHand} >= ${t.reserved} and ${t.quarantined} >= 0`)]);
export const stockMovements = pgTable("stock_movements", {
  id: id(), variantId: uuid().notNull().references(() => variants.id), locationId: uuid().notNull().references(() => locations.id),
  onHand: integer().notNull().default(0), reserved: integer().notNull().default(0), quarantined: integer().notNull().default(0),
  reason: text().notNull(), sourceType: text().notNull(), sourceId: text().notNull(), note: text(), unitCost: money(),
  actorId: uuid().references(() => users.id), createdAt: created(),
}, (t) => [index().on(t.variantId, t.createdAt), uniqueIndex("one_opening_balance").on(t.variantId, t.locationId).where(sql`reason = 'opening_balance'`)]);
export const reservations = pgTable("reservations", {
  id: id(), orderLineId: uuid().notNull().references(() => orderLines.id), variantId: uuid().notNull().references(() => variants.id),
  qty: integer().notNull(), createdAt: created(),
}, (t) => [unique().on(t.orderLineId), check("reservation_qty", sql`${t.qty} >= 0`)]);

// ---------- Cart ----------
export const carts = pgTable("carts", {
  id: id(), userId: uuid().unique().references(() => users.id), tokenHash: text().unique(), coupon: text(), updatedAt: created(),
});
export const cartItems = pgTable("cart_items", {
  cartId: uuid().notNull().references(() => carts.id, { onDelete: "cascade" }), variantId: uuid().notNull().references(() => variants.id),
  qty: integer().notNull(), seenPrice: money().notNull(),
}, (t) => [primaryKey({ columns: [t.cartId, t.variantId] }), check("cart_qty", sql`${t.qty} between 1 and 99`)]);

// ---------- Orders and payments ----------
export const orders = pgTable("orders", {
  id: id(), number: text().notNull().unique(), userId: uuid().references(() => users.id), email: text().notNull(), accessHash: text().notNull(),
  status: text({ enum: ["pending_payment", "confirmed", "on_hold", "cancelled", "completed"] }).notNull().default("pending_payment"),
  paymentStatus: text({ enum: ["unpaid", "paid", "partially_refunded", "refunded", "not_required"] }).notNull().default("unpaid"),
  fulfilmentStatus: text({ enum: ["unfulfilled", "partial", "fulfilled"] }).notNull().default("unfulfilled"),
  holdReason: text(), currency: text().notNull(), subtotal: money().notNull(), discount: money().notNull(), shipping: money().notNull(), tax: money().notNull(), total: money().notNull(),
  address: jsonb().$type<Address>().notNull(), deliveryName: text().notNull(), promotionId: uuid().references(() => promotions.id), promotionLabel: text(),
  policy: jsonb().$type<{ returnDays: number }>().notNull(), cartId: uuid(), idempotencyKey: text().notNull().unique(), replacementOf: uuid(),
  reservedUntil: ts(), createdAt: created(),
}, (t) => [index().on(t.userId), index().on(t.status)]);
export const orderLines = pgTable("order_lines", {
  id: id(), orderId: uuid().notNull().references(() => orders.id), variantId: uuid().notNull().references(() => variants.id),
  sku: text().notNull(), description: text().notNull(), qty: integer().notNull(), unitPrice: money().notNull(), discount: money().notNull(),
  taxRateBps: integer().notNull(), tax: money().notNull(), total: money().notNull(),
  qtyCancelled: integer().notNull().default(0), qtyShipped: integer().notNull().default(0), qtyReturned: integer().notNull().default(0), qtyRefunded: integer().notNull().default(0),
  costTotal: money().notNull().default(0),
}, (t) => [index().on(t.orderId), check("line_qty", sql`${t.qtyCancelled} + ${t.qtyShipped} <= ${t.qty} and ${t.qtyReturned} <= ${t.qtyShipped} and ${t.qtyRefunded} <= ${t.qty}`)]);
export const orderEvents = pgTable("order_events", {
  id: id(), orderId: uuid().notNull().references(() => orders.id), kind: text({ enum: ["order", "payment", "fulfilment", "delivery", "return", "refund"] }).notNull(),
  message: text().notNull(), public: boolean().notNull().default(true), actorId: uuid().references(() => users.id), createdAt: created(),
}, (t) => [index().on(t.orderId)]);
export const payments = pgTable("payments", {
  id: id(), orderId: uuid().notNull().references(() => orders.id), provider: text().notNull(), providerRef: text().unique(),
  amount: money().notNull(), currency: text().notNull(), status: text({ enum: ["created", "pending", "captured", "failed"] }).notNull().default("created"),
  capturedAt: ts(), createdAt: created(),
}, (t) => [index().on(t.orderId)]);
/** Durable inbox for provider callbacks. eventId is unique, so duplicates are ignored. */
export const paymentEvents = pgTable("payment_events", {
  id: id(), provider: text().notNull(), eventId: text().notNull(), payload: jsonb().$type<{ ref: string; status: "pending" | "succeeded" | "failed"; amount: number; currency: string }>().notNull(),
  processedAt: ts(), outcome: text(), receivedAt: created(),
}, (t) => [unique().on(t.provider, t.eventId)]);
export const refunds = pgTable("refunds", {
  id: id(), orderId: uuid().notNull().references(() => orders.id), paymentId: uuid().notNull().references(() => payments.id), returnId: uuid(),
  amount: money().notNull(), shipping: money().notNull().default(0), lines: jsonb().$type<{ lineId: string; qty: number }[]>().notNull(), reason: text().notNull(),
  status: text({ enum: ["requested", "approved", "submitted", "pending_confirmation", "confirmed", "failed", "rejected"] }).notNull().default("requested"),
  operationKey: text().notNull().unique(), requestedBy: uuid().references(() => users.id), approvedBy: uuid().references(() => users.id), confirmedAt: ts(), error: text(), createdAt: created(),
}, (t) => [index().on(t.orderId)]);
/** The simulated provider's own ledger. Stands in for a remote system. */
export const sandboxTransactions = pgTable("sandbox_transactions", {
  ref: text().primaryKey(), kind: text({ enum: ["charge", "refund"] }).notNull(), key: text().notNull().unique(), amount: money().notNull(), currency: text().notNull(),
  status: text({ enum: ["pending", "succeeded", "failed"] }).notNull(), returnUrl: text(), createdAt: created(),
});

// ---------- Fulfilment and returns ----------
export const shipments = pgTable("shipments", {
  id: id(), orderId: uuid().notNull().references(() => orders.id), status: text({ enum: ["packed", "shipped", "delivered", "exception", "lost", "voided"] }).notNull().default("packed"),
  carrier: text(), tracking: text(), note: text(), shippedAt: ts(), deliveredAt: ts(), operationKey: text().notNull().unique(), createdAt: created(),
}, (t) => [index().on(t.orderId)]);
export const shipmentLines = pgTable("shipment_lines", {
  shipmentId: uuid().notNull().references(() => shipments.id), orderLineId: uuid().notNull().references(() => orderLines.id), qty: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.shipmentId, t.orderLineId] })]);
export const returns = pgTable("returns", {
  id: id(), orderId: uuid().notNull().references(() => orders.id), status: text({ enum: ["requested", "authorized", "rejected", "received", "inspected", "closed"] }).notNull().default("requested"),
  reason: text().notNull(), note: text(), replacementOrderId: uuid(), operationKey: text().notNull().unique(), createdAt: created(),
}, (t) => [index().on(t.orderId)]);
export const returnLines = pgTable("return_lines", {
  id: id(), returnId: uuid().notNull().references(() => returns.id), orderLineId: uuid().notNull().references(() => orderLines.id), qty: integer().notNull(),
  disposition: text({ enum: ["restock", "quarantine", "write_off"] }),
});
export const attachments = pgTable("attachments", { id: id(), returnId: uuid().notNull().references(() => returns.id), file: text().notNull(), mime: text().notNull(), createdAt: created() });

// ---------- Purchasing ----------
export const suppliers = pgTable("suppliers", { id: id(), name: text().notNull().unique(), email: text().notNull().default(""), terms: text().notNull().default("") });
export const purchaseOrders = pgTable("purchase_orders", {
  id: id(), number: text().notNull().unique(), supplierId: uuid().notNull().references(() => suppliers.id),
  status: text({ enum: ["draft", "submitted", "approved", "partially_received", "received", "cancelled"] }).notNull().default("draft"),
  expectedOn: ts(), createdBy: uuid().references(() => users.id), approvedBy: uuid().references(() => users.id), createdAt: created(),
});
export const poLines = pgTable("po_lines", {
  id: id(), poId: uuid().notNull().references(() => purchaseOrders.id), variantId: uuid().notNull().references(() => variants.id), qty: integer().notNull(), unitCost: money().notNull(),
  received: integer().notNull().default(0), rejected: integer().notNull().default(0), cancelled: integer().notNull().default(0),
}, (t) => [unique().on(t.poId, t.variantId), check("po_qty", sql`${t.received} + ${t.cancelled} <= ${t.qty}`)]);
export const receipts = pgTable("receipts", { id: id(), poId: uuid().notNull().references(() => purchaseOrders.id), operationKey: text().notNull().unique(), actorId: uuid().references(() => users.id), createdAt: created() });
export const receiptLines = pgTable("receipt_lines", { id: id(), receiptId: uuid().notNull().references(() => receipts.id), poLineId: uuid().notNull().references(() => poLines.id), accepted: integer().notNull(), rejected: integer().notNull(), unitCost: money().notNull() });
export const supplierInvoices = pgTable("supplier_invoices", {
  id: id(), poId: uuid().notNull().references(() => purchaseOrders.id), reference: text().notNull(), amount: money().notNull(), createdAt: created(),
}, (t) => [unique().on(t.poId, t.reference)]);

// ---------- Support ----------
export const supportCases = pgTable("support_cases", {
  id: id(), subject: text().notNull(), email: text().notNull(), userId: uuid().references(() => users.id), orderNumber: text(),
  status: text({ enum: ["open", "waiting", "resolved"] }).notNull().default("open"), assigneeId: uuid().references(() => users.id), createdAt: created(),
});
export const caseMessages = pgTable("case_messages", { id: id(), caseId: uuid().notNull().references(() => supportCases.id), authorId: uuid().references(() => users.id), internal: boolean().notNull().default(false), body: text().notNull(), createdAt: created() });

// ---------- Finance ----------
export const payouts = pgTable("payouts", { id: id(), reference: text().notNull().unique(), paidOn: ts().notNull(), createdAt: created() });
export const payoutLines = pgTable("payout_lines", {
  id: id(), payoutId: uuid().notNull().references(() => payouts.id), type: text({ enum: ["charge", "refund", "dispute", "adjustment"] }).notNull(), providerRef: text().notNull(),
  amount: money().notNull(), fee: money().notNull().default(0), status: text({ enum: ["matched", "exception", "resolved"] }).notNull(), issue: text(), ownerId: uuid().references(() => users.id), resolution: text(),
}, (t) => [unique().on(t.type, t.providerRef)]);
export const exportBatches = pgTable("export_batches", { id: id(), csv: text().notNull(), rows: integer().notNull(), acknowledgedAt: ts(), actorId: uuid().references(() => users.id), createdAt: created() });
export const exportEntries = pgTable("export_entries", { key: text().primaryKey(), batchId: uuid().notNull().references(() => exportBatches.id) });

// ---------- Operations ----------
export const jobs = pgTable("jobs", {
  id: id(), type: text().notNull(), payload: jsonb().$type<Record<string, string>>().notNull(), status: text({ enum: ["queued", "running", "done", "failed"] }).notNull().default("queued"),
  attempts: integer().notNull().default(0), runAt: created(), lockedAt: ts(), lastError: text(), dedupeKey: text().unique(), createdAt: created(),
}, (t) => [index().on(t.status, t.runAt)]);
export const emails = pgTable("emails", { id: id(), to: text().notNull(), subject: text().notNull(), body: text().notNull(), status: text({ enum: ["queued", "sent"] }).notNull().default("queued"), orderId: uuid(), sentAt: ts(), createdAt: created() });
export const auditLog = pgTable("audit_log", {
  id: id(), actorId: uuid(), actor: text().notNull(), action: text().notNull(), entity: text().notNull(), entityId: text().notNull(), data: jsonb(), createdAt: created(),
}, (t) => [index().on(t.createdAt)]);
