import { ActionForm } from "@/components/action-form";
import { Back, Field, Section } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { IMPORT_COLUMNS } from "@/modules/catalog";
import { importCatalogue } from "../../actions";
export const metadata = { title: "Import products" };
export default async function Import() {
  await requireStaff("catalogue.edit");
  const pick = <Field label="CSV file" name="file" type="file" accept=".csv,text/csv" />;
  return <div className="max-w-xl"><Back href="/staff/products">Products</Back><h1 className="my-3">Import products</h1>
    <p>One row per variant. Rows match existing variants by SKU, so you can import the same file again safely.</p><p className="mt-3">Columns: <code className="break-words">{IMPORT_COLUMNS.join(", ")}</code>. Only sku, product and price are required.</p>
    <Section title="1. Check the file"><ActionForm action={importCatalogue} submit="Check file" variant="btn-2"><input type="hidden" name="mode" value="preview" readOnly />{pick}</ActionForm></Section>
    <Section title="2. Import it"><ActionForm action={importCatalogue} submit="Import products"><input type="hidden" name="mode" value="apply" readOnly />{pick}</ActionForm></Section></div>;
}
