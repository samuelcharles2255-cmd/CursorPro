import { Category, Listing, ListingImage, Job, User, Conversation, ChatMessage, Order, JobApplication, SavedJob } from "@/types";

const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
const API_BASE = RAW_API_URL || "http://127.0.0.1:8000";
const LOCAL_LISTINGS_KEY = "atrium_local_listings";

export function isLocalhostBackendOnRemoteOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const pageHost = window.location.hostname;
  const isPageLocal = pageHost === "localhost" || pageHost === "127.0.0.1";
  const isApiLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(API_BASE);
  return !isPageLocal && isApiLocal;
}

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === "TypeError" ||
    /failed to fetch|networkerror|load failed|fetch failed/i.test(err.message)
  );
}

function isPlaceholderToken(token?: string | null): boolean {
  return !token || token === "demo_token" || token === "jwt_phone_auth_token";
}

function getLocalListings(): Listing[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_LISTINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalListings(items: Listing[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_LISTINGS_KEY, JSON.stringify(items));
  } catch {
    // Retry without inline image payloads on older entries if storage quota is tight
    try {
      const compact = items.map((item, idx) =>
        idx === 0 ? item : { ...item, images: [] }
      );
      localStorage.setItem(LOCAL_LISTINGS_KEY, JSON.stringify(compact));
    } catch {
      console.warn("Unable to persist local listings to storage.");
    }
  }
}

function filterFallbackListings(
  items: Listing[],
  params: Record<string, string | number | undefined>
): Listing[] {
  let filtered = [...items];
  if (params.search) {
    const q = String(params.search).toLowerCase();
    filtered = filtered.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.description?.toLowerCase().includes(q) ||
        i.ward?.toLowerCase().includes(q) ||
        i.district?.toLowerCase().includes(q)
    );
  }
  if (params.category) {
    filtered = filtered.filter(
      (i) => String(i.category) === String(params.category) || i.category_slug === params.category
    );
  }
  if (params.condition) {
    filtered = filtered.filter(
      (i) => i.condition.toLowerCase() === String(params.condition).toLowerCase()
    );
  }
  return filtered;
}

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "item"}-${Math.random().toString(36).slice(2, 6)}`;
}

function buildLocalListing(data: any): Listing {
  const catId = Number(data.category) || 1;
  const catObj = FALLBACK_CATEGORIES.find((c) => c.id === catId) || FALLBACK_CATEGORIES[0];

  let sellerId = 1;
  let sellerName = "Lumina Luxury Tech";
  let sellerUsername = "lumina_tech";
  let sellerPhone = "+255755123456";
  if (typeof window !== "undefined") {
    try {
      const savedUser = localStorage.getItem("atrium_user");
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        sellerId = parsed.id || 1;
        sellerName = parsed.name || parsed.username || sellerName;
        sellerUsername = parsed.username || sellerUsername;
        sellerPhone = parsed.phone_number || sellerPhone;
      }
    } catch {
      // Ignore storage read error
    }
  }

  const listing: Listing = {
    id: Date.now(),
    title: String(data.title || "Untitled Listing"),
    slug: slugifyTitle(String(data.title || "item")),
    description: String(data.description || ""),
    price: Number(data.price) || 0,
    is_negotiable: Boolean(data.is_negotiable),
    category: catId,
    category_name: catObj?.name || "Marketplace",
    category_slug: catObj?.slug || "electronics",
    condition: data.condition || "LIKE_NEW",
    status: "ACTIVE",
    region: data.region || "Dar es Salaam",
    district: data.district || "Kinondoni",
    ward: data.ward || "",
    pickup_available: data.pickup_available !== false,
    delivery_available: data.delivery_available !== false,
    primary_image_url: null,
    seller_id: sellerId,
    seller_name: sellerName,
    seller_username: sellerUsername,
    seller_phone: sellerPhone,
    views_count: 1,
    images: [],
    attributes: Array.isArray(data.attributes_data) ? data.attributes_data : [],
    created_at: new Date().toISOString(),
  };

  const existing = getLocalListings();
  saveLocalListings([listing, ...existing]);
  return listing;
}

async function fileToCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

// Fallback executive jobs for immediate display and offline assurance
export const FALLBACK_JOBS: Job[] = [
  {
    id: 1,
    title: "Senior Full-Stack Engineer (Core Banking & Payments)",
    company_name: "CRDB Bank Plc",
    company_logo: null,
    location: "Dar es Salaam, Tanzania",
    country: "Tanzania",
    employment_type: "Full-Time",
    experience_level: "Senior Level",
    is_remote: false,
    salary_min: 6500000,
    salary_max: 8500000,
    salary_currency: "TSh",
    posted_at: new Date().toISOString(),
    description: "Lead architecting and deploying distributed microservices for CRDB's next-gen omnichannel payment gateway and merchant APIs.",
  },
  {
    id: 2,
    title: "Head of Digital Channels & Mobile Innovation",
    company_name: "NMB Bank Plc",
    company_logo: null,
    location: "Dar es Salaam, Tanzania",
    country: "Tanzania",
    employment_type: "Full-Time",
    experience_level: "Executive / Lead",
    is_remote: false,
    salary_min: 12000000,
    salary_max: 16000000,
    salary_currency: "TSh",
    posted_at: new Date().toISOString(),
    description: "Direct retail digital banking strategy across iOS, Android, and USSD banking platforms serving over 6M account holders across East Africa.",
  },
  {
    id: 3,
    title: "Lead Cloud Infrastructure Architect (Fintech Cloud)",
    company_name: "Vodacom Tanzania (M-Pesa)",
    company_logo: null,
    location: "Dar es Salaam, Tanzania",
    country: "Tanzania",
    employment_type: "Full-Time",
    experience_level: "Principal",
    is_remote: true,
    salary_min: 9000000,
    salary_max: 12500000,
    salary_currency: "TSh",
    posted_at: new Date().toISOString(),
    description: "Oversee multi-region Kubernetes clusters and high-throughput transaction brokers handling over 300 million monthly transactions.",
  },
  {
    id: 4,
    title: "RM Agribusiness Cash Crops Specialist",
    company_name: "Equity Bank",
    company_logo: null,
    location: "Dar es Salaam, Tanzania",
    country: "Tanzania",
    employment_type: "Full-Time",
    experience_level: "Mid-Senior",
    is_remote: false,
    salary_min: 4500000,
    salary_max: 6000000,
    salary_currency: "TSh",
    posted_at: new Date().toISOString(),
    description: "Manage strategic corporate agribusiness portfolios and structured commodity trade finance facilities across the EAC corridor.",
  },
  {
    id: 5,
    title: "Senior Product Designer (Design Systems & Fintech)",
    company_name: "Tigo / Axian Group",
    company_logo: null,
    location: "Dar es Salaam, Tanzania",
    country: "Tanzania",
    employment_type: "Full-Time",
    experience_level: "Senior Level",
    is_remote: true,
    salary_min: 5500000,
    salary_max: 7500000,
    salary_currency: "TSh",
    posted_at: new Date().toISOString(),
    description: "Design accessible, tactile, and high-conversion financial products and merchant dashboards across East Africa.",
  },
  {
    id: 6,
    title: "Director of Financial Markets & Regional Treasury",
    company_name: "Standard Chartered Bank",
    company_logo: null,
    location: "Dar es Salaam, Tanzania",
    country: "Tanzania",
    employment_type: "Full-Time",
    experience_level: "Director",
    is_remote: false,
    salary_min: 18000000,
    salary_max: 24000000,
    salary_currency: "TSh",
    posted_at: new Date().toISOString(),
    description: "Direct macro rates trading, FX hedging solutions, and institutional capital market strategies for multinational conglomerates.",
  },
];

// Fallback high-ticket listings for offline/prerender assurance
export const FALLBACK_LISTINGS: Listing[] = [
  {
    id: 1,
    title: "MacBook Pro 16\" M3 Max (64GB RAM / 2TB SSD) Space Black",
    slug: "macbook-pro-16-m3-max-space-black",
    description: "Pristine condition flagship Apple MacBook Pro M3 Max. Liquid Retina XDR display, 16-core CPU, 40-core GPU. Complete with original MagSafe charger, braided cable, and AppleCare+ warranty until late 2026. Perfect for AI engineering and 8K video pipelines.",
    price: 7850000,
    is_negotiable: true,
    category: 1,
    category_name: "Electronics & Gadgets",
    category_slug: "electronics",
    condition: "LIKE_NEW",
    status: "ACTIVE",
    region: "Dar es Salaam",
    district: "Kinondoni",
    ward: "Masaki",
    primary_image_url: "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1200&q=80",
    seller_id: 1,
    seller_name: "Lumina Luxury Tech",
    seller_phone: "+255755123456",
    views_count: 342,
    attributes: [
      { name: "Processor", value: "Apple M3 Max 16-Core" },
      { name: "RAM", value: "64GB Unified Memory" },
      { name: "Storage", value: "2TB PCIe SSD" },
      { name: "Color", value: "Space Black" },
    ],
    created_at: new Date().toISOString(),
  },
  {
    id: 2,
    title: "Rolex Submariner Date 41mm 'Kermit' Oystersteel (Ref. 126610LV)",
    slug: "rolex-submariner-date-41mm-kermit",
    description: "Original Rolex Submariner Date 41mm green Cerachrom bezel with black dial. Complete with original presentation green box, chronometer certificate card, tags, and extra links. Verified authentic with papers. Available for in-person jeweler escrow in Dar es Salaam.",
    price: 38500000,
    is_negotiable: false,
    category: 2,
    category_name: "Luxury & Fashion",
    category_slug: "luxury-fashion",
    condition: "NEW",
    status: "ACTIVE",
    region: "Dar es Salaam",
    district: "Kinondoni",
    ward: "Oysterbay",
    primary_image_url: "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1200&q=80",
    seller_id: 1,
    seller_name: "Lumina Luxury Tech",
    seller_phone: "+255755123456",
    views_count: 819,
    attributes: [
      { name: "Brand", value: "Rolex" },
      { name: "Model", value: "Submariner Date 126610LV" },
      { name: "Case Size", value: "41mm" },
      { name: "Bezel", value: "Green Cerachrom" },
    ],
    created_at: new Date().toISOString(),
  },
  {
    id: 3,
    title: "Sony Alpha A7R V Full-Frame Mirrorless Camera + GM 24-70mm f/2.8 II",
    slug: "sony-alpha-a7r-v-gm-lens-bundle",
    description: "61.0 MP full-frame Exmor R BSI CMOS sensor with dedicated AI processing unit. Exceptional autofocus tracking, 8K video recording, and 8-stop image stabilization. Bundled with Sony FE 24-70mm F2.8 GM II lens and dual Lexar CFexpress Type A cards.",
    price: 11200000,
    is_negotiable: true,
    category: 1,
    category_name: "Electronics & Gadgets",
    category_slug: "electronics",
    condition: "LIKE_NEW",
    status: "ACTIVE",
    region: "Dar es Salaam",
    district: "Ilala",
    ward: "Kariakoo",
    primary_image_url: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1200&q=80",
    seller_id: 1,
    seller_name: "Lumina Luxury Tech",
    seller_phone: "+255755123456",
    views_count: 421,
    attributes: [
      { name: "Sensor", value: "61MP Full-Frame" },
      { name: "Lens", value: "Sony FE 24-70mm f/2.8 GM II" },
      { name: "Video", value: "8K 24p / 4K 60p" },
    ],
    created_at: new Date().toISOString(),
  },
  {
    id: 4,
    title: "Range Rover Autobiography P530 V8 Long Wheelbase (2023)",
    slug: "range-rover-autobiography-p530-v8-2023",
    description: "Santorini Black with Perlino Semi-Aniline executive rear leather seating. Twin-turbocharged 4.4L V8 engine generating 523 HP. Meridian Signature 1600W Sound System, active noise cancellation, rear-wheel steering, and air suspension. Clean local registration with low mileage.",
    price: 520000000,
    is_negotiable: true,
    category: 3,
    category_name: "Vehicles & Automotive",
    category_slug: "automotive",
    condition: "LIKE_NEW",
    status: "ACTIVE",
    region: "Dar es Salaam",
    district: "Kinondoni",
    ward: "Masaki",
    primary_image_url: "https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=1200&q=80",
    seller_id: 1,
    seller_name: "Lumina Luxury Tech",
    seller_phone: "+255755123456",
    views_count: 1403,
    attributes: [
      { name: "Year", value: "2023" },
      { name: "Engine", value: "4.4L Twin-Turbo V8" },
      { name: "Mileage", value: "14,200 km" },
    ],
    created_at: new Date().toISOString(),
  },
  {
    id: 5,
    title: "Executive Waterfront Penthouse - 4 Bedroom with Ocean Terrace",
    slug: "executive-waterfront-penthouse-msasani",
    description: "Panoramic Indian Ocean horizon views. 480 sq meters of architectural luxury with double-height ceiling living salon, Poggenpohl kitchen with Miele appliances, private plunge pool on terrace, and 24/7 biometric security with 3 underground parking slots.",
    price: 1450000000,
    is_negotiable: true,
    category: 4,
    category_name: "Real Estate & Living",
    category_slug: "real-estate",
    condition: "NEW",
    status: "ACTIVE",
    region: "Dar es Salaam",
    district: "Kinondoni",
    ward: "Msasani",
    primary_image_url: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
    seller_id: 1,
    seller_name: "Lumina Luxury Tech",
    seller_phone: "+255755123456",
    views_count: 2190,
    attributes: [
      { name: "Bedrooms", value: "4 Ensuite" },
      { name: "Floor Area", value: "480 m²" },
      { name: "Security", value: "24/7 Biometric & Guarded" },
    ],
    created_at: new Date().toISOString(),
  },
  {
    id: 6,
    title: "Enterprise Cloud Architecture & High-Scale Design Advisory",
    slug: "enterprise-cloud-architecture-design-advisory",
    description: "Comprehensive fractional CTO and principal cloud architect advisory for fintechs, marketplaces, and high-concurrency systems. Architecture reviews, SOC2/ISO compliance hardening, Kubernetes orchestration, and database scaling.",
    price: 9500000,
    is_negotiable: false,
    category: 5,
    category_name: "Services & Consultancies",
    category_slug: "services",
    condition: "NEW",
    status: "ACTIVE",
    region: "Dar es Salaam",
    district: "Ilala",
    ward: "Posta / Kisutu",
    primary_image_url: "https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=1200&q=80",
    seller_id: 1,
    seller_name: "Lumina Luxury Tech",
    seller_phone: "+255755123456",
    views_count: 512,
    attributes: [
      { name: "Advisory Type", value: "High-Scale Cloud & Distributed Systems" },
      { name: "Engagement", value: "Monthly Executive Retainer" },
    ],
    created_at: new Date().toISOString(),
  },
];

export const FALLBACK_CATEGORIES: Category[] = [
  {
    id: 1,
    name: "Electronics & Gadgets",
    slug: "electronics",
    description: "High-performance computing, flagship smartphones, and pro audio gear.",
    icon: "smartphone",
    image: "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=800&q=80",
    display_order: 1,
    listings_count: 2,
    subcategories: [
      { id: 11, name: "Smartphones", slug: "smartphones", description: "", icon: "", display_order: 1 },
      { id: 12, name: "Laptops & MacBooks", slug: "laptops", description: "", icon: "", display_order: 2 },
      { id: 13, name: "Audio & Headphones", slug: "audio", description: "", icon: "", display_order: 3 },
      { id: 14, name: "Cameras & Drones", slug: "cameras", description: "", icon: "", display_order: 4 },
    ],
  },
  {
    id: 2,
    name: "Luxury & Fashion",
    slug: "luxury-fashion",
    description: "Designer timepieces, bespoke apparel, leather goods, and fine jewelry.",
    icon: "watch",
    image: "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80",
    display_order: 2,
    listings_count: 1,
    subcategories: [
      { id: 21, name: "Swiss Watches", slug: "watches", description: "", icon: "", display_order: 1 },
      { id: 22, name: "Designer Footwear", slug: "footwear", description: "", icon: "", display_order: 2 },
      { id: 23, name: "Leather Bags", slug: "bags", description: "", icon: "", display_order: 3 },
    ],
  },
  {
    id: 3,
    name: "Vehicles & Automotive",
    slug: "automotive",
    description: "Prestige SUVs, luxury sedans, electric vehicles, and verified classics.",
    icon: "car",
    image: "https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=800&q=80",
    display_order: 3,
    listings_count: 1,
    subcategories: [
      { id: 31, name: "SUVs & 4x4", slug: "suvs", description: "", icon: "", display_order: 1 },
      { id: 32, name: "Luxury Sedans", slug: "sedans", description: "", icon: "", display_order: 2 },
      { id: 33, name: "Electric Vehicles", slug: "evs", description: "", icon: "", display_order: 3 },
    ],
  },
  {
    id: 4,
    name: "Real Estate & Living",
    slug: "real-estate",
    description: "Prime residential penthouses, executive apartments, and architectural villas.",
    icon: "home",
    image: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80",
    display_order: 4,
    listings_count: 1,
    subcategories: [
      { id: 41, name: "Villas & Mansions", slug: "villas", description: "", icon: "", display_order: 1 },
      { id: 42, name: "Serviced Penthouses", slug: "penthouses", description: "", icon: "", display_order: 2 },
      { id: 43, name: "Commercial Spaces", slug: "commercial", description: "", icon: "", display_order: 3 },
    ],
  },
  {
    id: 5,
    name: "Services & Consultancies",
    slug: "services",
    description: "High-end product design, cloud architecture, and corporate advisory.",
    icon: "briefcase",
    image: "https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=800&q=80",
    display_order: 5,
    listings_count: 1,
    subcategories: [
      { id: 51, name: "UI/UX & Product Design", slug: "design", description: "", icon: "", display_order: 1 },
      { id: 52, name: "Cloud Architecture", slug: "cloud", description: "", icon: "", display_order: 2 },
      { id: 53, name: "Executive Retainers", slug: "retainers", description: "", icon: "", display_order: 3 },
    ],
  },
];

export async function fetchListings(
  params: Record<string, string | number | undefined> = {},
  token?: string
): Promise<{ count: number; results: Listing[] }> {
  const localItems = getLocalListings();

  if (isLocalhostBackendOnRemoteOrigin()) {
    const filtered = filterFallbackListings([...localItems, ...FALLBACK_LISTINGS], params);
    return { count: filtered.length, results: filtered };
  }

  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== "") query.set(key, String(val));
  });

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!isPlaceholderToken(token)) headers["Authorization"] = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}/api/listings/?${query.toString()}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    const remoteResults: Listing[] = Array.isArray(data) ? data : (data.results || []);
    const matchingLocal = filterFallbackListings(localItems, params).filter(
      (local) => !remoteResults.some((r) => r.id === local.id || r.slug === local.slug)
    );
    const merged = [...matchingLocal, ...remoteResults];
    return {
      count: (data.count ?? remoteResults.length) + matchingLocal.length,
      results: merged,
    };
  } catch (err) {
    console.warn("Using fallback listings:", err);
    const filtered = filterFallbackListings([...localItems, ...FALLBACK_LISTINGS], params);
    return { count: filtered.length, results: filtered };
  }
}

export async function fetchListingBySlug(slug: string): Promise<Listing | null> {
  const localMatch = getLocalListings().find((i) => i.slug === slug || String(i.id) === slug);
  if (localMatch && isLocalhostBackendOnRemoteOrigin()) {
    return localMatch;
  }

  if (!isLocalhostBackendOnRemoteOrigin()) {
    try {
      // 1. Try direct lookup by slug or ID
      const res = await fetch(`${API_BASE}/api/listings/${slug}/`, { cache: "no-store" });
      if (res.ok) {
        return await res.json();
      }
      // 2. Try query param filter
      const queryRes = await fetch(`${API_BASE}/api/listings/?slug=${slug}`, { cache: "no-store" });
      if (queryRes.ok) {
        const data = await queryRes.json();
        const item = Array.isArray(data) ? data[0] : (data.results && data.results[0]);
        if (item) return item;
      }
    } catch (e) {
      console.warn("fetchListingBySlug API error:", e);
    }
  }

  if (localMatch) return localMatch;
  const match = FALLBACK_LISTINGS.find((i) => i.slug === slug || String(i.id) === slug);
  return match || null;
}

export async function fetchListingById(id: number | string): Promise<Listing | null> {
  const localMatch = getLocalListings().find((i) => String(i.id) === String(id));
  if (isLocalhostBackendOnRemoteOrigin()) {
    return localMatch || FALLBACK_LISTINGS.find((i) => String(i.id) === String(id)) || null;
  }

  try {
    const res = await fetch(`${API_BASE}/api/listings/${id}/`, { cache: "no-store" });
    if (res.ok) return await res.json();
  } catch (e) {
    console.warn("fetchListingById error:", e);
  }
  return localMatch || FALLBACK_LISTINGS.find((i) => String(i.id) === String(id)) || null;
}

export async function createListing(data: any, token?: string): Promise<Listing> {
  if (isLocalhostBackendOnRemoteOrigin()) {
    return buildLocalListing(data);
  }

  try {
    const res = await fetch(`${API_BASE}/api/listings/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || errorData.detail || JSON.stringify(errorData) || `Failed to create listing: ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    if (isNetworkFetchError(err)) {
      console.warn("Backend unreachable, saving listing locally:", err);
      return buildLocalListing(data);
    }
    throw err;
  }
}

function updateLocalListing(id: number | string, updater: (item: Listing) => Listing | null): Listing | null {
  const locals = getLocalListings();
  const idx = locals.findIndex((i) => String(i.id) === String(id));
  if (idx === -1) return null;
  const updated = updater(locals[idx]);
  if (updated === null) {
    saveLocalListings(locals.filter((_, i) => i !== idx));
    return null;
  }
  locals[idx] = updated;
  saveLocalListings(locals);
  return updated;
}

export async function markListingSold(id: number | string, token?: string): Promise<Listing> {
  const localUpdated = updateLocalListing(id, (item) => ({ ...item, status: "SOLD" }));
  if (localUpdated || isLocalhostBackendOnRemoteOrigin()) {
    if (localUpdated) return localUpdated;
  }
  const res = await fetch(`${API_BASE}/api/listings/${id}/mark_sold/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to mark sold: ${res.status}`);
  }
  return await res.json();
}

export async function renewListing(id: number | string, token?: string): Promise<Listing> {
  const localUpdated = updateLocalListing(id, (item) => ({ ...item, status: "ACTIVE" }));
  if (localUpdated) return localUpdated;
  const res = await fetch(`${API_BASE}/api/listings/${id}/renew/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to renew listing: ${res.status}`);
  }
  return await res.json();
}

export async function deleteListing(id: number | string, token?: string): Promise<boolean> {
  const locals = getLocalListings();
  if (locals.some((i) => String(i.id) === String(id))) {
    updateLocalListing(id, () => null);
    return true;
  }
  const res = await fetch(`${API_BASE}/api/listings/${id}/`, {
    method: "DELETE",
    headers: {
      ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  return res.ok || res.status === 204;
}

export async function approveListing(id: number | string, token?: string): Promise<Listing> {
  const localUpdated = updateLocalListing(id, (item) => ({ ...item, status: "ACTIVE" }));
  if (localUpdated) return localUpdated;
  const res = await fetch(`${API_BASE}/api/listings/${id}/approve/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`Failed to approve listing: ${res.status}`);
  return await res.json();
}

export async function rejectListing(id: number | string, token?: string): Promise<Listing> {
  const localUpdated = updateLocalListing(id, (item) => ({ ...item, status: "REJECTED" }));
  if (localUpdated) return localUpdated;
  const res = await fetch(`${API_BASE}/api/listings/${id}/reject/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`Failed to reject listing: ${res.status}`);
  return await res.json();
}

async function attachImageLocally(
  listingId: number,
  file: File,
  isPrimary: boolean,
  order: number
): Promise<ListingImage | null> {
  const dataUrl = await fileToCompressedDataUrl(file);
  const newImg: ListingImage = {
    id: Date.now() + order,
    image: dataUrl,
    is_primary: isPrimary,
    order,
    created_at: new Date().toISOString(),
  };
  const updated = updateLocalListing(listingId, (item) => {
    const images = [...(item.images || []), newImg];
    return {
      ...item,
      images,
      primary_image_url: isPrimary || !item.primary_image_url ? dataUrl : item.primary_image_url,
    };
  });
  return updated ? newImg : null;
}

export async function uploadListingImage(
  listingId: number,
  file: File,
  isPrimary: boolean,
  token?: string,
  order: number = 0
) {
  const isLocal = getLocalListings().some((i) => i.id === listingId);
  if (isLocal || isLocalhostBackendOnRemoteOrigin()) {
    return await attachImageLocally(listingId, file, isPrimary, order);
  }

  const formData = new FormData();
  formData.append("image", file);
  formData.append("is_primary", String(isPrimary));
  formData.append("order", String(order));

  try {
    const res = await fetch(`${API_BASE}/api/listings/${listingId}/upload_image/`, {
      method: "POST",
      headers: {
        ...(!isPlaceholderToken(token) ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || errData.detail || `Failed to upload image: ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    if (isNetworkFetchError(err)) {
      return await attachImageLocally(listingId, file, isPrimary, order);
    }
    throw err;
  }
}

export async function fetchCategories(): Promise<Category[]> {
  if (isLocalhostBackendOnRemoteOrigin()) {
    return FALLBACK_CATEGORIES;
  }
  try {
    const res = await fetch(`${API_BASE}/api/categories/`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.results;
      if (list && list.length > 0) return list;
    }
  } catch (e) {
    console.warn("fetchCategories API error:", e);
  }
  return FALLBACK_CATEGORIES;
}

export async function fetchJobs(params: Record<string, string | number | undefined> = {}): Promise<Job[]> {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== "") query.set(key, String(val));
  });

  try {
    const res = await fetch(`${API_BASE}/api/jobs/?${query.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.results || []);
      if (list && list.length > 0) return list;
    }
  } catch (e) {
    console.warn("fetchJobs API error:", e);
  }

  // Filter fallback jobs if query provided
  let filtered = [...FALLBACK_JOBS];
  if (params.search) {
    const q = String(params.search).toLowerCase();
    filtered = filtered.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.company_name?.toLowerCase().includes(q) ||
        j.description?.toLowerCase().includes(q)
    );
  }
  return filtered;
}

export async function fetchJobById(id: string | number): Promise<Job | null> {
  try {
    const res = await fetch(`${API_BASE}/api/jobs/${id}/`, { cache: "no-store" });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn("fetchJobById API error:", e);
  }
  const fallback = FALLBACK_JOBS.find((j) => String(j.id) === String(id));
  return fallback || null;
}

/* =========================================================================
   ORDERS & ESCROW CHECKOUT API
   ========================================================================= */

export async function createOrder(data: any, token?: string): Promise<Order> {
  const res = await fetch(`${API_BASE}/api/orders/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || JSON.stringify(err) || `Failed to create order: ${res.status}`);
  }
  return await res.json();
}

export async function fetchOrders(token?: string): Promise<Order[]> {
  try {
    const res = await fetch(`${API_BASE}/api/orders/`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : (data.results || []);
    }
  } catch (e) {
    console.warn("fetchOrders error:", e);
  }
  return [];
}

export async function fetchOrderByNumber(orderNumber: string, token?: string): Promise<Order | null> {
  try {
    const res = await fetch(`${API_BASE}/api/orders/${orderNumber}/`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      cache: "no-store",
    });
    if (res.ok) return await res.json();
  } catch (e) {
    console.warn("fetchOrderByNumber error:", e);
  }
  return null;
}

/* =========================================================================
   MESSAGING & CONVERSATIONS API
   ========================================================================= */

export async function fetchConversations(token: string): Promise<Conversation[]> {
  try {
    const res = await fetch(`${API_BASE}/api/conversations/`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn("fetchConversations error:", e);
  }
  return [];
}

export async function fetchConversationMessages(convId: number | string, token: string): Promise<ChatMessage[]> {
  try {
    const res = await fetch(`${API_BASE}/api/conversations/${convId}/messages/`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn("fetchConversationMessages error:", e);
  }
  return [];
}

export async function sendMessage(convId: number | string, content: string, token: string): Promise<ChatMessage> {
  const res = await fetch(`${API_BASE}/api/conversations/${convId}/messages/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to send message: ${res.status}`);
  }
  return await res.json();
}

export async function startConversation(listingId: number, initialMessage: string, token: string): Promise<Conversation> {
  const res = await fetch(`${API_BASE}/api/conversations/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      listing_id: listingId,
      initial_message: initialMessage,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || JSON.stringify(err) || `Failed to start chat: ${res.status}`);
  }
  return await res.json();
}

/* =========================================================================
   AUTHENTICATION & USER PROFILE API
   ========================================================================= */

export async function loginWithEmail(email: string, password: string): Promise<{ tokens: { access: string; refresh: string }; user: User }> {
  const res = await fetch(`${API_BASE}/api/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || err.error || (err.non_field_errors && err.non_field_errors[0]) || "Invalid credentials.");
  }
  return await res.json();
}

export async function registerUser(payload: {
  email: string;
  username?: string;
  name?: string;
  phone_number?: string;
  password: string;
  role?: string;
}): Promise<{ tokens: { access: string; refresh: string }; user: User }> {
  const res = await fetch(`${API_BASE}/api/auth/register/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg =
      err.email?.[0] ||
      err.phone_number?.[0] ||
      err.username?.[0] ||
      err.password?.[0] ||
      err.detail ||
      err.error ||
      "Registration failed.";
    throw new Error(msg);
  }
  return await res.json();
}

export async function requestPhoneOTP(phoneNumber: string): Promise<{ message: string; phone_number: string; dev_otp?: string }> {
  const res = await fetch(`${API_BASE}/api/auth/request-phone-otp/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone_number: phoneNumber }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to dispatch verification code.");
  }
  return await res.json();
}

export async function verifyPhoneOTP(phoneNumber: string, otpCode: string, token?: string): Promise<any> {
  const res = await fetch(`${API_BASE}/api/auth/verify-phone/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ phone_number: phoneNumber, otp_code: otpCode }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.otp_code?.[0] || "Invalid or expired verification code.");
  }
  return await res.json();
}

export async function fetchCurrentUser(token: string): Promise<User> {
  const res = await fetch(`${API_BASE}/api/users/me/`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Failed to load profile: ${res.status}`);
  return await res.json();
}

export async function updateCurrentUser(data: Partial<User>, token: string): Promise<User> {
  const res = await fetch(`${API_BASE}/api/users/me/`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || "Failed to update profile.");
  }
  return await res.json();
}

export async function changePassword(oldPassword: string, newPassword: string, token: string): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/password/change/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || "Failed to change password.");
  }
  return await res.json();
}

export async function requestPasswordReset(identifier: string): Promise<{ message: string; dev_reset_code?: string }> {
  const payload = identifier.includes("@") ? { email: identifier } : { phone_number: identifier };
  const res = await fetch(`${API_BASE}/api/auth/password/reset/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to request password reset.");
  }
  return await res.json();
}

export async function confirmPasswordReset(identifier: string, code: string, newPassword: string): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/password/reset/confirm/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: identifier.includes("@") ? identifier : undefined,
      phone_number: !identifier.includes("@") ? identifier : undefined,
      code,
      new_password: newPassword,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to reset password.");
  }
  return await res.json();
}

export async function refreshAccessToken(refreshToken: string): Promise<{ access: string }> {
  const res = await fetch(`${API_BASE}/api/auth/token/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: refreshToken }),
  });
  if (!res.ok) throw new Error("Token refresh failed");
  return await res.json();
}

/* =========================================================================
   CAREER APPLICATIONS & SAVED ROLES API
   ========================================================================= */

export async function applyForJob(
  jobId: number,
  data: { full_name: string; email: string; phone: string; cover_letter?: string; resume_url?: string },
  token: string
): Promise<JobApplication> {
  const res = await fetch(`${API_BASE}/api/job-applications/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      job: jobId,
      ...data,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || err.error || "Failed to submit application.");
  }
  return await res.json();
}

export async function fetchJobApplications(token: string): Promise<JobApplication[]> {
  try {
    const res = await fetch(`${API_BASE}/api/job-applications/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : (data.results || []);
    }
  } catch (e) {
    console.warn("fetchJobApplications error:", e);
  }
  return [];
}

export async function toggleSaveJob(jobId: number, token: string): Promise<{ saved: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/saved-jobs/toggle/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ job_id: jobId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to toggle saved role.");
  }
  return await res.json();
}

export async function fetchSavedJobs(token: string): Promise<SavedJob[]> {
  try {
    const res = await fetch(`${API_BASE}/api/saved-jobs/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : (data.results || []);
    }
  } catch (e) {
    console.warn("fetchSavedJobs error:", e);
  }
  return [];
}

export async function toggleFavorite(listingId: number, token: string): Promise<{ favorited: boolean }> {
  const res = await fetch(`${API_BASE}/api/favorites/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ listing_id: listingId }),
  });
  if (!res.ok) throw new Error("Failed to toggle favorite");
  return await res.json();
}

export async function fetchFavorites(token: string): Promise<any[]> {
  try {
    const res = await fetch(`${API_BASE}/api/favorites/`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : (data.results || []);
    }
  } catch (e) {
    console.warn("fetchFavorites error:", e);
  }
  return [];
}


