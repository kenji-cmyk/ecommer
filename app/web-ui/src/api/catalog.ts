import { apiOrigin } from "./config";
import { sessionFetch } from './session';

export interface Variant {
  ID: string;
  size: string;
  available: boolean;
}

export interface Product {
  ID: string;
  name: string;
  price: number;
  image: string;
  imageHeight: number;
  vendor: string;
  optionLabel: string;
  url: string;
  variants: Variant[];
}

export interface LookItem {
  position: number;
  pinX: number;
  pinY: number;
  isNew: boolean;
  product: Product;
}

export interface Look {
  ID: string;
  name: string;
  image: string;
  imageLarge: string;
  discountPercent: number;
  items: LookItem[];
}

export const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export async function fetchProductImages(signal: AbortSignal): Promise<Map<string, string>> {
  let url: URL | undefined = new URL('/odata/v4/catalog/Products?$expand=variants($select=ID)&$select=image', apiOrigin);
  const images = new Map<string, string>();
  while (url) {
    const response = await sessionFetch(url, { signal });
    if (!response.ok) throw new Error('Product images could not be loaded.');
    const page: { value: { image: string; variants: { ID: string }[] }[]; '@odata.nextLink'?: string } = await response.json();
    for (const product of page.value) {
      for (const variant of product.variants) images.set(variant.ID, product.image);
    }
    url = page['@odata.nextLink'] ? new URL(page['@odata.nextLink'], url) : undefined;
  }
  return images;
}

export async function fetchLooks(signal: AbortSignal): Promise<Look[]> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const query = new URLSearchParams({
    $orderby: "position",
    $expand:
      "items($orderby=position;$expand=product($expand=variants($orderby=position)))",
  });
  try {
    const response = await sessionFetch(
      new URL("/odata/v4/catalog/Looks?" + query, apiOrigin),
      { signal: requestSignal },
    );
    if (!response.ok) throw new Error("The runway could not load.");
    const data: { value: Look[] } = await response.json();
    return data.value.map((look) => ({
      ...look,
      items: look.items.map((item) => ({
        ...item,
        product: { ...item.product, price: Number(item.product.price) },
      })),
    }));
  } catch (error) {
    if (requestSignal.reason?.name === "TimeoutError") {
      throw new Error("The runway took too long to load. Please try again.");
    }
    throw error;
  }
}
