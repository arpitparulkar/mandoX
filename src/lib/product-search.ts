import { z } from "zod";

export const SearchInputSchema = z.object({
  query: z.string().trim().min(2).max(500),
  currency: z.string().regex(/^[A-Z]{3}$/),
  maxPriceMinor: z.number().int().positive().max(1_000_000).optional(),
  limit: z.number().int().min(1).max(20).default(10),
}).strict();

export const ProductOfferSchema = z.object({
  offerId: z.string().min(1).max(200),
  merchantId: z.string().min(1).max(200),
  merchantName: z.string().min(1).max(200),
  amountMinor: z.number().int().positive().max(10_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  availability: z.enum(["InStock", "OutOfStock", "Unknown"]),
  condition: z.string().max(40).nullable(),
  url: z.string().url().max(2000),
}).strict();

export const ProductSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(500),
  description: z.string().max(2000).nullable(),
  category: z.string().min(1).max(100),
  brand: z.string().max(200).nullable(),
  imageUrl: z.string().url().max(2000).nullable(),
  sellerRating: z.number().min(0).max(5).nullable(),
  deliveryDays: z.number().int().positive().nullable(),
  offers: z.array(ProductOfferSchema).max(20),
}).strict();

export type ProductOffer = z.infer<typeof ProductOfferSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type ProductSearchResult = { products: Product[]; source: "channel3" | "fixtures" };
export interface ProductSearchProvider {
  search(input: z.infer<typeof SearchInputSchema>): Promise<ProductSearchResult>;
  getProduct(productId: string): Promise<Product | null>;
}

const CHANNEL3_SEARCH_URL = "https://api.trychannel3.com/v1/search";
const RawChannel3ResponseSchema = z.object({ products: z.array(z.unknown()).max(100) }).passthrough();

// Channel3 documents POST /v1/search, x-api-key auth, products[] results,
// and prices/URLs on offers. See https://docs.trychannel3.com/guides/make-a-search,
// https://docs.trychannel3.com/guides/product, and https://docs.trychannel3.com/guides/offer.
export class Channel3ProductSearchProvider implements ProductSearchProvider {
  private readonly seen = new Map<string, Product>();
  constructor(private readonly apiKey: string, private readonly fallback: ProductSearchProvider, private readonly fetcher: typeof fetch = fetch) {}

  async search(input: z.infer<typeof SearchInputSchema>): Promise<ProductSearchResult> {
    const parsed = SearchInputSchema.parse(input);
    if (!this.apiKey) return this.fallback.search(parsed);
    try {
      const response = await this.fetcher(CHANNEL3_SEARCH_URL, {
        method: "POST",
        headers: { "x-api-key": this.apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ query: parsed.query, limit: parsed.limit }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return this.fallback.search(parsed);
      }
      const raw = RawChannel3ResponseSchema.parse(await response.json() as unknown);
      const products = raw.products.flatMap((record) => {
        const product = normalizeChannel3Product(record);
        return product ? [product] : [];
      }).filter((product) => product.offers.some((offer) => offer.currency === parsed.currency && offer.availability !== "OutOfStock" && (parsed.maxPriceMinor === undefined || offer.amountMinor <= parsed.maxPriceMinor)));
      for (const product of products) this.seen.set(product.id, product);
      return { products: products.slice(0, parsed.limit), source: "channel3" };
    } catch {
      return this.fallback.search(parsed);
    }
  }

  async getProduct(productId: string): Promise<Product | null> {
    const id = z.string().min(1).max(200).safeParse(productId);
    if (!id.success) return null;
    return this.seen.get(id.data) ?? this.fallback.getProduct(id.data);
  }
}

export class FixtureProductSearchProvider implements ProductSearchProvider {
  async search(input: z.infer<typeof SearchInputSchema>): Promise<ProductSearchResult> {
    const parsed = SearchInputSchema.parse(input);
    const terms = parsed.query.normalize("NFKC").toLocaleLowerCase("en-US").split(/\s+/).filter((term) => term.length > 1);
    const products = PRODUCT_FIXTURES
      .filter((product) => {
        const haystack = `${product.title} ${product.description ?? ""} ${product.category} ${product.brand ?? ""}`.normalize("NFKC").toLocaleLowerCase("en-US");
        return terms.length === 0 || terms.some((term) => haystack.includes(term));
      })
      .filter((product) => product.offers.some((offer) => offer.currency === parsed.currency && offer.availability !== "OutOfStock" && (parsed.maxPriceMinor === undefined || offer.amountMinor <= parsed.maxPriceMinor)))
      .slice(0, parsed.limit);
    return { products, source: "fixtures" };
  }

  async getProduct(productId: string): Promise<Product | null> {
    return PRODUCT_FIXTURES.find((product) => product.id === productId) ?? null;
  }
}

function normalizeChannel3Product(input: unknown): Product | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.title !== "string") return null;
  const rawCategory = raw.category;
  const category = typeof rawCategory === "string" ? rawCategory : rawCategory && typeof rawCategory === "object" && "title" in rawCategory && typeof rawCategory.title === "string" ? rawCategory.title : "Uncategorized";
  const offers = Array.isArray(raw.offers) ? raw.offers.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const offer = entry as Record<string, unknown>;
    const price = offer.price && typeof offer.price === "object" ? offer.price as Record<string, unknown> : null;
    if (!price || typeof price.amount !== "number" || !Number.isFinite(price.amount) || typeof price.currency !== "string" || typeof offer.domain !== "string" || typeof offer.url !== "string") return [];
    const currency = offerCurrencySchema.safeParse(price.currency.toUpperCase());
    const amountMinor = currency.success ? decimalToMinor(price.amount, currency.data) : null;
    const safeUrl = safeOfferUrl(offer.url, offer.domain);
    if (!currency.success || amountMinor === null || !safeUrl) return [];
    const availability = offer.availability === "InStock" ? "InStock" : offer.availability === "OutOfStock" ? "OutOfStock" : "Unknown";
    const normalized = ProductOfferSchema.safeParse({
      offerId: `${raw.id}-${index}`,
      merchantId: offer.domain.toLocaleLowerCase("en-US"),
      merchantName: offer.domain,
      amountMinor,
      currency: currency.data,
      availability,
      condition: typeof offer.condition === "string" ? offer.condition.slice(0, 40) : null,
      url: safeUrl,
    });
    return normalized.success ? [normalized.data] : [];
  }) : [];
  if (offers.length === 0) return null;
  const imageUrl = readImageUrl(raw.images);
  const candidate = {
    id: raw.id.slice(0, 200),
    title: raw.title.slice(0, 500),
    description: typeof raw.description === "string" ? raw.description.slice(0, 2000) : null,
    category: category.slice(0, 100),
    brand: readBrand(raw.brands),
    imageUrl,
    // The documented product/offer schema does not include merchant rating or delivery estimates.
    sellerRating: null,
    deliveryDays: null,
    offers,
  };
  const parsed = ProductSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function decimalToMinor(amount: number, currency: string): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const value = amount.toString();
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match) return null;
  const exponent = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  if ((match[2]?.length ?? 0) > exponent) return null;
  const minor = BigInt(match[1]!) * (BigInt(10) ** BigInt(exponent)) + BigInt((match[2] ?? "").padEnd(exponent, "0") || "0");
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
}

const offerCurrencySchema = z.string().regex(/^[A-Z]{3}$/);
function safeOfferUrl(value: string, domain: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.hostname === "buy.trychannel3.com" || url.hostname === "www.buy.trychannel3.com" || url.hostname.toLowerCase() === domain.toLowerCase()) return url.toString();
    return null;
  } catch { return null; }
}

function readBrand(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const brand = value.find((entry) => entry && typeof entry === "object" && "name" in entry && typeof entry.name === "string") as { name: string } | undefined;
  return brand?.name.slice(0, 200) ?? null;
}

function readImageUrl(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const image = entry as Record<string, unknown>;
    const candidate = typeof image.cleaned_url === "string" ? image.cleaned_url : image.url;
    if (typeof candidate === "string") {
      try {
        const url = new URL(candidate);
        if (url.protocol === "https:") return url.toString();
      } catch { /* Ignore malformed external image URLs. */ }
    }
  }
  return null;
}

const fixtureRows: Array<[string, string, string, string, number, string[]]> = [
  ["speaker-mini", "Mini Bluetooth Speaker", "Audio", "SoundNest", 3499, ["speaker", "audio", "bluetooth"]],
  ["headphones-studio", "Studio Wireless Headphones", "Audio", "SoundNest", 7999, ["headphones", "audio", "wireless"]],
  ["earbuds-sport", "Sport Wireless Earbuds", "Audio", "Aural", 4999, ["earbuds", "audio", "sport"]],
  ["desk-lamp", "Adjustable LED Desk Lamp", "Home & Office", "BrightWorks", 2899, ["lamp", "desk", "office"]],
  ["desk-organizer", "Bamboo Desk Organizer", "Home & Office", "Field & Form", 2199, ["organizer", "desk", "office"]],
  ["notebook-set", "Recycled Paper Notebook Set", "Office Supplies", "Paperloop", 1299, ["notebook", "paper", "office"]],
  ["water-bottle", "Insulated Stainless Water Bottle", "Outdoor", "Trailmark", 2499, ["bottle", "water", "outdoor"]],
  ["travel-mug", "Leakproof Travel Mug", "Kitchen", "Hearthside", 1899, ["mug", "travel", "coffee"]],
  ["coffee-grinder", "Compact Coffee Grinder", "Kitchen", "Hearthside", 4499, ["coffee", "grinder", "kitchen"]],
  ["tea-kettle", "Electric Temperature Kettle", "Kitchen", "Hearthside", 6899, ["kettle", "tea", "kitchen"]],
  ["yoga-mat", "Non-Slip Exercise Yoga Mat", "Fitness", "MoveWell", 3299, ["yoga", "fitness", "exercise"]],
  ["resistance-bands", "Resistance Band Set", "Fitness", "MoveWell", 1599, ["fitness", "bands", "exercise"]],
  ["running-belt", "Lightweight Running Belt", "Fitness", "Trailmark", 1799, ["running", "fitness", "belt"]],
  ["cookware-pan", "Ceramic Nonstick Frying Pan", "Kitchen", "Hearthside", 3999, ["pan", "cookware", "kitchen"]],
  ["cutting-board", "Reversible Bamboo Cutting Board", "Kitchen", "Field & Form", 1699, ["cutting", "board", "kitchen"]],
  ["plant-pot", "Self-Watering Indoor Planter", "Garden", "Green Corner", 1999, ["planter", "plant", "garden"]],
  ["garden-gloves", "Breathable Garden Gloves", "Garden", "Green Corner", 999, ["gloves", "garden"]],
  ["dog-leash", "Reflective Everyday Dog Leash", "Pet Supplies", "Pawpath", 1499, ["dog", "leash", "pet"]],
  ["cat-bed", "Washable Cat Resting Bed", "Pet Supplies", "Pawpath", 3599, ["cat", "bed", "pet"]],
  ["puzzle-wood", "Wooden Logic Puzzle", "Toys & Games", "Playcraft", 2299, ["puzzle", "game", "wood"]],
  ["building-set", "Creative Building Block Set", "Toys & Games", "Playcraft", 5499, ["building", "toy", "blocks"]],
  ["scarf-cotton", "Soft Cotton Everyday Scarf", "Accessories", "Field & Form", 2799, ["scarf", "cotton", "accessories"]],
  ["backpack-day", "Lightweight 18L Day Backpack", "Travel", "Trailmark", 6299, ["backpack", "travel", "outdoor"]],
  ["wallet-slim", "Slim Recycled-Fabric Wallet", "Accessories", "Field & Form", 2399, ["wallet", "accessories"]],
  ["charger-usb", "Dual-Port USB-C Wall Charger", "Electronics", "Northstar", 2599, ["charger", "usb-c", "electronics"]],
];

export const PRODUCT_FIXTURES: Product[] = fixtureRows.map(([id, title, category, brand, amountMinor, keywords]) => ({
  id,
  title,
  description: `Demo catalog item for ${keywords.join(", ")}. Product details and prices are illustrative.`,
  category,
  brand,
  imageUrl: null,
  sellerRating: null,
  deliveryDays: null,
  offers: [{ offerId: `${id}-offer`, merchantId: "demo-shop.example", merchantName: "Demo Shop", amountMinor, currency: "USD", availability: "InStock", condition: "new", url: "https://demo-shop.example/products/" + id }],
}));
