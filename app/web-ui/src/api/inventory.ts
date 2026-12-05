import { apiOrigin } from "./config";
import { sessionFetch } from './session';

export interface ProductStock {
  ID: string;
  name: string;
  image: string;
  category: string;
  variantCount: number;
  totalUnits: number;
  lowStockCount: number;
}

export interface SizeStock {
  ID: string;
  product_ID: string;
  size: string;
  position: number;
  stock: number;
}

export interface Summary {
  productCount: number;
  variantCount: number;
  totalUnits: number;
  lowStockCount: number;
}

async function read<T>(path: string, signal: AbortSignal): Promise<T[]> {
  let url: URL | undefined = new URL(
    "/odata/v4/inventory/" + path,
    apiOrigin,
  );
  const rows: T[] = [];
  while (url) {
    const response = await sessionFetch(url, { signal });
    if (!response.ok) throw new Error("Unable to load inventory data.");
    const page: { value: T[]; "@odata.nextLink"?: string } =
      await response.json();
    rows.push(...page.value);
    url = page["@odata.nextLink"]
      ? new URL(page["@odata.nextLink"], url)
      : undefined;
  }
  return rows;
}

export async function fetchInventory(signal: AbortSignal) {
  const [summary, products, variants] = await Promise.all([
    read<Summary>("Summary", signal),
    read<ProductStock>("ProductStock?$orderby=name", signal),
    read<SizeStock>("VariantStock?$orderby=product_ID,position", signal),
  ]);
  return { summary: summary[0], products, variants };
}
