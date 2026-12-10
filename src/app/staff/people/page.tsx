import { eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { Field, Hidden, Reveal, Section, Select, Table } from "@/components/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { ROLES } from "@/modules/permissions";
import { addStaff, editStaff, resetMfa } from "../actions";
export const metadata = { title: "People" };
const roles = Object.entries(ROLES).map(([k, r]): [string, string] => [k, r.label]);
export default async function People() {
  const me = await requireStaff("staff.manage"), us = await db.select().from(users).where(eq(users.kind, "staff")).orderBy(users.name);
  return <><h1 className="mb-4">People</h1><Reveal label="Add a staff member"><ActionForm action={addStaff} submit="Add staff member"><Field label="Name" name="name" /><Field label="Email" name="email" type="email" /><Select label="Role" name="role" options={roles} /></ActionForm></Reveal>
    <Table caption="Staff" head={["Name", "Email", "Two-step sign-in", "Access"]} rows={us.map((u) => [u.name, u.email, u.totpEnabled ? "On" : "Not set up", u.id === me.id ? `${ROLES[u.role ?? ""]?.label} (you)` : <Reveal key="r" label={`${ROLES[u.role ?? ""]?.label}${u.active ? "" : ", no access"}`}><ActionForm action={editStaff} submit="Save access" variant="btn-2" key={`${u.role}${u.active}`}><Hidden id={u.id} /><Select label="Role" name="role" defaultValue={u.role ?? ""} options={roles} /><Select label="Can sign in" name="active" defaultValue={String(u.active)} options={[["true", "Yes"], ["false", "No"]]} /></ActionForm>{u.totpEnabled && <ActionForm action={resetMfa} submit="Reset two-step sign-in" variant="btn-3"><Hidden id={u.id} /></ActionForm>}</Reveal>])} />
    <Section title="What each role can do"><Table head={["Role", "Permissions"]} rows={Object.values(ROLES).map((r) => [r.label, r.perms.join(", ")])} /></Section></>;
}
