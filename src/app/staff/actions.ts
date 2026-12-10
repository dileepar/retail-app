"use server";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { caseMessages, categories, contentPages, exportBatches, products, promotions, sessions, suppliers, supportCases, taxCategories, users, variants } from "@/db/schema";
import { csvFile, date, emailOf, int, money, need, oneOf, quantities, staffAction, str, uuid } from "@/lib/action";
import { fail, parseCsv, slugify } from "@/lib/core";
import { hashPassword, token } from "@/lib/crypto";
import { savePhoto } from "@/lib/files";
import { audit, queueEmail } from "@/modules/audit";
import { applyImport, previewImport, setPrice, setStatus } from "@/modules/catalog";
import { createExport, importPayout, resolveException } from "@/modules/finance";
import { dispatchShipment, packShipment, updateShipment } from "@/modules/fulfilment";
import { countStock, resolveQuarantine } from "@/modules/inventory";
import { retryJob } from "@/modules/jobs";
import { cancelLines, setHold } from "@/modules/orders";
import { ROLES } from "@/modules/permissions";
import { addInvoice, advancePo, createPo, receivePo, setPoLine } from "@/modules/purchasing";
import { decideRefund, openRefund, refundExtraPayment } from "@/modules/refunds";
import { decideReturn, inspectReturn, refundReturn, replaceReturn, requestReturn } from "@/modules/returns";

// ---------- Catalogue ----------
export const createProduct = staffAction("catalogue.edit", async (f, a) => {
  const name = need(f, "name", "Name"), [tax] = await db.select().from(taxCategories).orderBy(taxCategories.name).limit(1);
  const [p] = await db.insert(products).values({ name, slug: slugify(name), taxCategoryId: tax.id }).returning();
  await audit(db, a, "product.create", "product", p.id, { name });
  redirect(`/staff/products/${p.id}`);
});
export const saveProduct = staffAction("catalogue.edit", async (f, a) => {
  const id = uuid(f, "id"), photo = await savePhoto(f.get("photo"), "products");
  const set = { name: need(f, "name", "Name"), slug: slugify(need(f, "slug", "Web address")), brand: str(f, "brand", 100), description: str(f, "description"), categoryId: str(f, "categoryId") ? uuid(f, "categoryId") : null, taxCategoryId: uuid(f, "taxCategoryId"), ...(photo && { image: `/media/${photo.name}` }) };
  await db.update(products).set(set).where(eq(products.id, id));
  await audit(db, a, "product.edit", "product", id, set);
});
export const changeStatus = staffAction("catalogue.edit", async (f, a) => { await db.transaction((tx) => setStatus(tx, a, uuid(f, "id"), oneOf(f, "status", ["draft", "published", "archived"]))); });
export const addVariant = staffAction("catalogue.edit", async (f, a) => {
  const sku = need(f, "sku", "SKU"); if (!/^[A-Za-z0-9._-]{2,40}$/.test(sku)) fail("SKU can only use letters, numbers, dots and dashes");
  const [v] = await db.insert(variants).values({ productId: uuid(f, "id"), sku, name: need(f, "name", "Name") }).returning();
  await audit(db, a, "variant.create", "variant", v.id, { sku }); return "Variant added. Now set its price";
});
export const toggleVariant = staffAction("catalogue.edit", async (f, a) => { const id = uuid(f, "id"), active = str(f, "active") === "true"; await db.update(variants).set({ active }).where(eq(variants.id, id)); await audit(db, a, active ? "variant.enable" : "variant.disable", "variant", id); });
export const changePrice = staffAction("price.edit", async (f, a) => { const from = date(f, "from"); await db.transaction((tx) => setPrice(tx, a, uuid(f, "id"), money(f, "amount"), from ?? undefined)); return from ? "Price change scheduled" : "Price changed"; });
export const addCategory = staffAction("catalogue.edit", async (f, a) => { const name = need(f, "name", "Name"); await db.insert(categories).values({ name, slug: slugify(name) }); await audit(db, a, "category.create", "category", name); return "Category added"; });
export const importCatalogue = staffAction("catalogue.edit", async (f, a) => {
  const { can } = await import("@/modules/permissions"), [u] = await db.select().from(users).where(eq(users.id, a.id!));
  if (!can(u.role, "price.edit")) fail("Importing also sets prices, which you don’t have permission to do");
  const { ok, errors } = await previewImport(db, parseCsv(await csvFile(f, "file")));
  const list = errors.slice(0, 10).map((e) => `row ${e.line}: ${e.message}`).join("; ");
  if (str(f, "mode") !== "apply") { if (errors.length) fail(`${errors.length} rows need fixing, ${ok.length} are ready. ${list}`); return `All ${ok.length} rows are ready: ${ok.filter((r) => r.action === "create").length} new, ${ok.filter((r) => r.action === "update").length} updates. Nothing has been changed yet`; }
  if (errors.length) fail(`Nothing was imported. Fix these first: ${list}`);
  if (ok.some((r) => r.opening > 0) && !can(u.role, "stock.adjust")) fail("This file sets opening stock, which you don’t have permission to do. Remove that column");
  await db.transaction((tx) => applyImport(tx, a, ok));
  return `Imported ${ok.length} rows. New products are drafts until you publish them`;
});
export const savePromotion = staffAction("price.edit", async (f, a) => {
  const type = oneOf(f, "type", ["percent", "fixed"]), value = type === "percent" ? int(f, "value", "Discount") : money(f, "value");
  if (value < 1 || (type === "percent" && value > 100)) fail("Discount must be between 1 and 100 percent");
  const startsAt = date(f, "startsAt") ?? new Date(), endsAt = date(f, "endsAt"); if (endsAt && endsAt <= startsAt) fail("The end must be after the start");
  const [p] = await db.insert(promotions).values({ name: need(f, "name", "Name"), code: str(f, "code", 40).toUpperCase() || null, type, value, startsAt, endsAt, minSubtotal: str(f, "min") ? money(f, "min") : 0, usageLimit: str(f, "limit") ? int(f, "limit", "Usage limit") : null, categoryId: str(f, "categoryId") ? uuid(f, "categoryId") : null }).returning();
  await audit(db, a, "promotion.create", "promotion", p.id, p); return "Promotion created";
});
export const togglePromotion = staffAction("price.edit", async (f, a) => { const id = uuid(f, "id"); await db.update(promotions).set({ active: sql`not ${promotions.active}` }).where(eq(promotions.id, id)); await audit(db, a, "promotion.toggle", "promotion", id); });
export const savePage = staffAction("content.edit", async (f, a) => { const slug = slugify(need(f, "slug", "Web address")), v = { title: need(f, "title", "Title"), body: need(f, "body", "Text") }; await db.insert(contentPages).values({ slug, ...v }).onConflictDoUpdate({ target: contentPages.slug, set: v }); await audit(db, a, "page.save", "page", slug); return "Page saved"; });

// ---------- Stock ----------
export const stockCount = staffAction("stock.adjust", async (f, a) => { await db.transaction((tx) => countStock(tx, a, uuid(f, "id"), int(f, "counted", "Count"), str(f, "note"))); return "Count saved"; });
export const stockQuarantine = staffAction("stock.adjust", async (f, a) => { await db.transaction((tx) => resolveQuarantine(tx, a, uuid(f, "id"), int(f, "qty", "Quantity"), oneOf(f, "to", ["restock", "write_off", "supplier_return"]), str(f, "note"))); return "Stock moved"; });
export const reorderPoint = staffAction("stock.adjust", async (f, a) => { const id = uuid(f, "id"), n = int(f, "point", "Reorder point"); await db.update(variants).set({ reorderPoint: n }).where(eq(variants.id, id)); await audit(db, a, "stock.reorder_point", "variant", id, { n }); });

// ---------- Purchasing ----------
export const addSupplier = staffAction("purchasing.edit", async (f, a) => { const name = need(f, "name", "Name"); await db.insert(suppliers).values({ name, email: str(f, "email", 200), terms: str(f, "terms", 200) }); await audit(db, a, "supplier.create", "supplier", name); return "Supplier added"; });
export const newPo = staffAction("purchasing.edit", async (f, a) => { const po = await createPo(a, uuid(f, "supplierId"), date(f, "expectedOn")); redirect(`/staff/purchasing/${po.id}`); });
export const poLine = staffAction("purchasing.edit", async (f, a) => { await setPoLine(a, uuid(f, "id"), uuid(f, "variantId"), int(f, "qty", "Quantity"), money(f, "cost")); return "Items updated"; });
export const poAdvance = staffAction("purchasing.edit", async (f, a) => { await advancePo(a, uuid(f, "id"), oneOf(f, "to", ["submitted", "draft", "cancelled"])); });
export const poApprove = staffAction("purchasing.approve", async (f, a) => { await advancePo(a, uuid(f, "id"), "approved"); return "Approved"; });
export const poReceive = staffAction("stock.receive", async (f, a) => {
  const bad = new Map(quantities(f, "bad").map((x) => [x.lineId, x.qty]));
  await receivePo(a, uuid(f, "id"), quantities(f, "good").map((x) => ({ lineId: x.lineId, accepted: x.qty, rejected: bad.get(x.lineId) ?? 0 })), uuid(f, "key")); return "Delivery recorded";
});
export const poInvoice = staffAction("purchasing.approve", async (f, a) => { await addInvoice(a, uuid(f, "id"), str(f, "reference", 100), money(f, "amount")); return "Invoice recorded"; });

// ---------- Orders ----------
export const orderCancel = staffAction("orders.cancel", async (f, a) => { await cancelLines(a, uuid(f, "id"), quantities(f), need(f, "reason", "Reason")); return "Items cancelled. Any refund is waiting for approval"; });
export const orderHold = staffAction("orders.hold", async (f, a) => { await setHold(a, uuid(f, "id"), str(f, "hold") === "true", str(f, "reason", 500)); });
export const orderPack = staffAction("orders.fulfil", async (f, a) => { await packShipment(a, uuid(f, "id"), quantities(f), uuid(f, "key")); return "Parcel packed"; });
export const parcelDispatch = staffAction("orders.fulfil", async (f, a) => { await dispatchShipment(a, uuid(f, "id"), str(f, "carrier", 100), str(f, "tracking", 100)); return "Parcel dispatched"; });
export const parcelUpdate = staffAction("orders.fulfil", async (f, a) => { await updateShipment(a, uuid(f, "id"), oneOf(f, "status", ["delivered", "exception", "lost", "voided"]), str(f, "note", 1000)); return "Parcel updated"; });
export const refundRequest = staffAction("refund.request", async (f, a) => {
  await db.transaction((tx) => openRefund(tx, a, { orderId: uuid(f, "id"), lines: quantities(f).filter((x) => x.qty > 0), includeShipping: !!str(f, "shipping"), reason: str(f, "reason", 500), key: uuid(f, "key") })); return "Refund requested. It now needs approval";
});
export const refundExtra = staffAction("refund.request", async (f, a) => { await refundExtraPayment(a, uuid(f, "id")); return "Refund requested"; });
export const refundDecide = staffAction("refund.approve", async (f, a) => { const yes = str(f, "approve") === "true"; await decideRefund(a, uuid(f, "id"), yes); return yes ? "Approved. The money is on its way" : "Declined"; });

// ---------- Returns ----------
export const returnCreate = staffAction("returns.manage", async (f, a) => { const r = await requestReturn(a, { orderId: uuid(f, "id"), lines: quantities(f), reason: need(f, "reason", "Reason"), note: str(f, "note"), key: uuid(f, "key"), staff: true }); redirect(`/staff/returns/${r!.id}`); });
export const returnStep = staffAction("returns.manage", async (f, a) => { await decideReturn(a, uuid(f, "id"), oneOf(f, "step", ["authorized", "rejected", "received"])); });
export const returnInspect = staffAction("returns.manage", async (f, a) => { await inspectReturn(a, uuid(f, "id"), Object.fromEntries([...f.keys()].filter((k) => k.startsWith("d:")).map((k) => [k.slice(2), oneOf(f, k, ["restock", "quarantine", "write_off"])]))); return "Inspection saved"; });
export const returnRefund = staffAction("refund.request", async (f, a) => { await refundReturn(a, uuid(f, "id"), !!str(f, "shipping")); return "Refund requested. It now needs approval"; });
export const returnReplace = staffAction("returns.manage", async (f, a) => { const o = await replaceReturn(a, uuid(f, "id")); return `Replacement order ${o.number} created`; });

// ---------- Support ----------
export const caseReply = staffAction("support.manage", async (f, a) => {
  const id = uuid(f, "id"), internal = !!str(f, "internal"), body = need(f, "body", "Message");
  await db.transaction(async (tx) => {
    const [c] = await tx.select().from(supportCases).where(eq(supportCases.id, id)); if (!c) return fail("Case not found");
    await tx.insert(caseMessages).values({ caseId: id, authorId: a.id, internal, body });
    if (!internal) { await queueEmail(tx, c.email, `Re: ${c.subject}`, body); await tx.update(supportCases).set({ status: "waiting" }).where(eq(supportCases.id, id)); }
  });
  return internal ? "Note added" : "Reply sent";
});
export const caseUpdate = staffAction("support.manage", async (f, a) => { const id = uuid(f, "id"), status = oneOf(f, "status", ["open", "waiting", "resolved"]); await db.update(supportCases).set({ status, assigneeId: str(f, "assignee") ? uuid(f, "assignee") : null }).where(eq(supportCases.id, id)); await audit(db, a, "case.update", "case", id, { status }); return "Case updated"; });

// ---------- Finance ----------
export const payoutImport = staffAction("finance.manage", async (f, a) => { await importPayout(a, str(f, "reference", 100), date(f, "paidOn") ?? new Date(), parseCsv(await csvFile(f, "file"))); return "Payout imported"; });
export const payoutResolve = staffAction("finance.manage", async (f, a) => { await resolveException(a, uuid(f, "id"), str(f, "resolution", 1000)); return "Resolved"; });
export const exportCreate = staffAction("finance.manage", async (_f, a) => { const b = await createExport(a); return `Export ready with ${b.rows} entries. Download it below`; });
export const exportAck = staffAction("finance.manage", async (f, a) => { const id = uuid(f, "id"); await db.update(exportBatches).set({ acknowledgedAt: new Date() }).where(eq(exportBatches.id, id)); await audit(db, a, "accounting.ack", "export", id); });

// ---------- People and system ----------
export const addStaff = staffAction("staff.manage", async (f, a) => {
  const role = oneOf(f, "role", Object.keys(ROLES)), email = emailOf(f);
  const [u] = await db.insert(users).values({ email, name: need(f, "name", "Name"), kind: "staff", role, passwordHash: await hashPassword(token()) }).onConflictDoNothing().returning();
  if (!u) return fail("That email already has an account");
  await audit(db, a, "staff.create", "user", u.id, { email, role }); return "Added. Ask them to use “Reset a forgotten password” to set one";
});
export const editStaff = staffAction("staff.manage", async (f, a) => {
  const id = uuid(f, "id"), role = oneOf(f, "role", Object.keys(ROLES)), active = oneOf(f, "active", ["true", "false"]) === "true";
  if (id === a.id) fail("You can’t change your own access. Ask another administrator");
  const [u] = await db.update(users).set({ role, active }).where(sql`${users.id} = ${id} and ${users.kind} = 'staff'`).returning(); if (!u) return fail("Person not found");
  await db.delete(sessions).where(eq(sessions.userId, id));
  await audit(db, a, "staff.edit", "user", id, { role, active }); return "Saved. They’ll need to sign in again";
});
export const resetMfa = staffAction("staff.manage", async (f, a) => { const id = uuid(f, "id"); if (id === a.id) fail("Ask another administrator to do this"); await db.update(users).set({ totpEnabled: false, totpSecret: null, totpLastStep: null }).where(eq(users.id, id)); await db.delete(sessions).where(eq(sessions.userId, id)); await audit(db, a, "staff.reset_mfa", "user", id); return "Two-step sign-in reset"; });
export const jobRetry = staffAction("system.manage", async (f, a) => { await retryJob(a, uuid(f, "id")); return "Queued again"; });
