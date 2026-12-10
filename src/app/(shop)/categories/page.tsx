import { CategoryTiles } from "@/components/category-tiles";
import { shopCategories } from "@/modules/catalog";
export const metadata = { title: "All departments" };
export default async function Categories() { return <><h1 className="mb-6">All departments</h1><CategoryTiles cats={await shopCategories()} /></>; }
