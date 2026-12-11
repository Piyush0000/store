import { cache } from 'react';
import { getApiBase, getApiUrl, withStoreId } from './config';
import { resolveMediaTree } from './media';
import type { CategoryImagesConfig } from './category-card-style';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BrandColors {
  primary: string;
  secondary: string;
  accent: string;
  background?: string;
  headerBackground: string;
  headerText: string;
  footerBackground: string;
  footerText: string;
  textColor: string;
}

export interface Customization {
  festivalTheme?: import('./festival-theme').FestivalTheme;
  logo: string | null;
  favicon: string | null;
  brandColors: BrandColors;
  typography: { headingFont: string; bodyFont: string };
  heroSection: { title: string; subtitle: string; backgroundImage: string; ctaText: string; ctaLink: string };
  aboutSection: { title: string; content: string; image: string };
  contactInfo: { email: string; phone: string; address: string };
  headerConfig: { showSearch: boolean; showCart: boolean; showWishlist: boolean; storeName: string; logoUrl: string };
  footerConfig: { showAbout: boolean; showContact: boolean; showSocial: boolean; showNewsletter: boolean };
  homePageConfig: {
    heroEnabled: boolean;
    featuredEnabled: boolean;
    categoriesEnabled: boolean;
    images: string[];
    videoUrl?: string;
    productPageBadge?:
      | { icon?: string; text?: string; color?: string }
      | { icon?: string; text?: string; color?: string }[];
  };
  socialLinks: { facebook?: string; instagram?: string; twitter?: string; linkedin?: string; tiktok?: string };
  navLinks: { label: string; href: string }[];
  ctaButtons: any[];
  features: { title: string; description: string; icon: string }[];
  productSections: { id: string; type: string; title: string; subtitle?: string; categoryFilter?: string; limit: number }[];
  newsletter: { heading: string; subtext: string };
  announcementBar: { text: string };
  metaTitle: string;
  metaDescription: string;
  metaPixel?: string;
  headerStyle?: any;
  footerStyle?: {
    backgroundColor?: string;
    bio?: string;
    policyLayout?: "horizontal" | "vertical";
    policyColumnTitle?: string;
    [key: string]: any;
  };
  footerContent?: {
    backgroundColor?: string;
    bio?: string;
    description?: string;
    policyLayout?: "horizontal" | "vertical";
    policyColumnTitle?: string;
    contact?: {
      phone?: string;
      email?: string;
      address?: string;
    };
    socials?: {
      facebook?: string;
      instagram?: string;
      twitter?: string;
      tiktok?: string;
    };
    [key: string]: any;
  };
  categoryImages?: CategoryImagesConfig;
  shippingSettings?: {
    enabled?: boolean;
    shippingFee?: number;
    freeShippingThreshold?: number;
    shippingLabel?: string;
  };
  reelsSection?: {
    enabled?: boolean;
    displayType?: "carousel" | "grid" | "stories" | "pop" | "sales-page" | "ugc" | "shop-carousel";
    heading?: string;
    eyebrow?: string;
    reels?: Array<{
      id: string;
      title: string;
      sub: string;
      category: string;
      videoUrl: string;
      ctaLink?: string;
      productId?: string;
      productName?: string;
      productPrice?: number | string;
      productImage?: string;
      productSlug?: string;
      posterUrl?: string;
    }>;
  };
  fakeSalesPopup?: {
    enabled?: boolean;
    intervalSeconds?: number;
    delaySeconds?: number;
  };
  floatingLogo?: {
    enabled?: boolean;
    imageUrl?: string;
    linkUrl?: string;
  };
  testimonialsSection?: {
    enabled?: boolean;
    title?: string;
    testimonials?: Array<{ id: string; name: string; description: string; image?: string; rating?: number; date?: string; ctaLink?: string }>;
  };
  bannersSection?: {
    enabled?: boolean;
    title?: string;
    banners?: Array<{
      id: string;
      image?: string;
      link?: string;
      title?: string;
      subtitle?: string;
      buttonText?: string;
      openInNewTab?: boolean;
    }>;
  };
  faqSection?: {
    enabled?: boolean;
    title?: string;
    subtitle?: string;
    headingColor?: string;
    displayStyle?: "accordion" | "cards" | "grid";
    faqs?: Array<{
      id: string;
      question: string;
      answer: string;
      isActive?: boolean;
    }>;
  };
  trustBadgesSection?: {
    enabled?: boolean;
    layout?: "classic" | "stacked" | "round" | "semicircle" | "matrix" | "minimal" | "horizontal";
    borderColor?: string;
    borderStyle?: "none" | "solid" | "dashed" | "dotted";
    borderWidth?: number;
    animationEnabled?: boolean;
    animationDirection?: "rightToLeft" | "leftToRight";
    badgeSize?: number;
    logoSize?: number;
    backgroundColor?: string;
    badgeColor?: string;
    titleColor?: string;
    descriptionColor?: string;
    iconColor?: string;
    badges?: Array<{
      id: string;
      image?: string;
      imageAlt?: string;
      title?: string;
      description?: string;
    }>;
  };
  mostBuySection?: {
    enabled?: boolean;
    image?: string;
    heading?: string;
    description?: string;
    buttonText?: string;
    buttonLink?: string;
    sectionColor?: string;
    cardColor?: string;
    headingColor?: string;
    descriptionColor?: string;
    buttonColor?: string;
    buttonTextColor?: string;
  };
  homepageSections?: Array<{ id: string; type: string; name: string; enabled: boolean; refIndex?: number; instanceData?: any }>;
}

export interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  options: Record<string, string>;
}

export interface ProductReviewMedia {
  url: string;
  type: 'image' | 'video';
}

export interface ProductReview {
  id: string;
  userName: string;
  rating: number;
  title: string;
  content: string;
  media?: ProductReviewMedia[];
  createdAt: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice: number;
  sku: string;
  stock: number;
  images: string[];
  category: string;
  tags: string[];
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  variants: ProductVariant[];
  reviews: ProductReview[];
  averageRating: number;
  reviewCount: number;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  link: string;
  backgroundColor: string;
  textColor: string;
}

export interface LegalPage {
  type: 'TERMS_OF_SERVICE' | 'PRIVACY_POLICY' | 'REFUND_POLICY' | 'SHIPPING_POLICY';
  title: string;
  content: string;
}

export interface StorePage {
  id: string;
  storeId: string;
  title: string;
  slug: string;
  content: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Store {
  id: string;
  name: string;
  subdomain: string;
  customDomain: string | null;
  description: string;
  logo: string | null;
  category: string;
  theme: string;
  createdAt: string;
}

export interface Testimonial {
  id: string;
  date: string;
  name: string;
  image: string;
  rating: number;
  ctaLink: string;
  description: string;
}

export interface TestimonialSection {
  enabled?: boolean;
  title?: string;
  testimonials?: Testimonial[];
}

export interface StorefrontData {
  success: boolean;
  store: Store;
  customization: Customization;
  settings: {
    currency: string;
    timezone: string;
    contactEmail: string;
    contactPhone: string;
    enabledGateways: Record<string, {
      enabled: boolean;
      keyId?: string;
      discountPercent?: number;
      mode?: "percent" | "amount";
      value?: number;
    }>;
    codFee?: number;
    orderOtpEnabled?: boolean;
  };
  announcements: Announcement[];
  legalPages: LegalPage[];
  products: Product[];
  testimonialsSection?: TestimonialSection;
  categories: string[];
  theme: { id: string; name: string; slug: string; category: string };
}

// ─── Public Endpoints ────────────────────────────────────────────────────────

const DUMMY_PRODUCTS = [
  {
    id: 'prod-1',
    slug: 'sample-product-1',
    name: 'Sample Product',
    description: 'This is a sample product description. It highlights the features of the item.',
    price: 1999,
    compareAtPrice: 2999,
    sku: 'SMP-001',
    stock: 10,
    images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?q=80&w=600&auto=format&fit=crop'],
    category: 'sample-category',
    tags: ['sample', 'new'],
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: false,
    variants: [],
    reviews: [],
    averageRating: 4.5,
    reviewCount: 12,
  },
  {
    id: 'prod-2',
    slug: 'sample-product-2',
    name: 'Featured Item',
    description: 'Another sample product to demonstrate layout and styling.',
    price: 3499,
    compareAtPrice: 4999,
    sku: 'SMP-002',
    stock: 5,
    images: ['https://images.unsplash.com/photo-1505740420928-5e560c06d30e?q=80&w=600&auto=format&fit=crop'],
    category: 'sample-category',
    tags: ['featured', 'premium'],
    isFeatured: true,
    isBestSeller: false,
    isNewArrival: true,
    variants: [],
    reviews: [],
    averageRating: 4.8,
    reviewCount: 24,
  }
] as Product[];

const MOCK_STOREFRONT: StorefrontData = {
  success: true,
  store: { id: 's-1', name: 'Demo Store', subdomain: 'demo', customDomain: null, description: 'Welcome to our generic demo store.', logo: null, category: 'General', theme: 'default', createdAt: '' },
  customization: {} as any,
  settings: { currency: 'INR', timezone: 'Asia/Kolkata', contactEmail: 'contact@example.com', contactPhone: '', enabledGateways: {}, codFee: 40 },
  announcements: [],
  legalPages: [],
  products: DUMMY_PRODUCTS,
  testimonialsSection: {
    enabled: true,
    title: 'What Our Customers Say',
    testimonials: [
      {
        id: 'testi-1782338023236',
        date: '',
        name: 'Zainab Alam',
        image: '',
        rating: 5,
        ctaLink: '',
        description: 'Very nice product with great packet\n'
      }
    ]
  },
  categories: ['sample-category', 'featured-items'],
  theme: { id: '1', name: 'default', slug: 'default', category: 'all' }
};


// ─── Internal API Secret Header Helper ──────────────────────────────────────────
const getInternalHeaders = (): Record<string, string> => {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return {};
  return {
    'x-storefront-internal': secret,
  };
};

export const fetchStorefront = cache(async (
  subdomain?: string,
  storeId?: string,
  options: { includeProducts?: boolean; includeLegal?: boolean } = {},
): Promise<StorefrontData> => {
  const apiUrl = new URL(withStoreId(getApiUrl(subdomain), storeId));
  apiUrl.searchParams.set('reviewMode', 'summary');
  if (options.includeProducts === false) apiUrl.searchParams.set('includeProducts', 'false');
  if (options.includeLegal === false) apiUrl.searchParams.set('includeLegal', 'false');

  // Step 2: Use cache: 'no-store' for customization so Next.js data cache never serves
  // stale customizations after a merchant saves. Backend versioned cache handles caching.
  // React cache() provides per-request deduplication across RootLayout and Page.
  const fetchOptions: RequestInit = {
    cache: 'no-store',
    headers: getInternalHeaders(),
  };

  // Perform request with a single retry for resilience against transient hiccups
  let lastError: any = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(apiUrl.toString(), fetchOptions);
      if (!res.ok) {
        throw new Error(`Storefront request failed (${res.status}) for ${apiUrl}`);
      }
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.message || 'Failed to fetch storefront');
      }
      return resolveMediaTree(data);
    } catch (err) {
      lastError = err;
      if (attempt === 1) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }

  console.error('[storefront-api] Error fetching storefront after retry:', lastError);
  throw lastError;
});

export interface CataloguePageResult {
  products: Product[];
  pagination: { total: number; limit: number; offset: number; hasMore: boolean };
}

export const fetchCataloguePage = cache(async (
  subdomain: string,
  storeId: string,
  filters: { category?: string; search?: string; stream?: string; sort?: string; offset?: number; limit?: number },
): Promise<CataloguePageResult> => {
  const apiUrl = new URL(withStoreId(`${getApiBase()}/${encodeURIComponent(subdomain || 'preview')}/products`, storeId));
  apiUrl.searchParams.set('reviewMode', 'summary');
  apiUrl.searchParams.set('limit', String(filters.limit ?? 24));
  apiUrl.searchParams.set('offset', String(filters.offset ?? 0));
  if (filters.category) apiUrl.searchParams.set('category', filters.category);
  if (filters.search) apiUrl.searchParams.set('search', filters.search);
  if (filters.sort) apiUrl.searchParams.set('sort', filters.sort);
  const streamParams: Record<string, string> = {
    featured: 'isFeatured',
    'best-seller': 'isBestSeller',
    'new-arrival': 'isNewArrival',
    'value-combo': 'isValueCombo',
  };
  const streamParam = streamParams[filters.stream || ''];
  if (streamParam) apiUrl.searchParams.set(streamParam, 'true');
  const isDev = process.env.NODE_ENV !== 'production';
  const fetchOptions: RequestInit = isDev
    ? { cache: 'no-store', headers: getInternalHeaders() }
    : { next: { revalidate: 300, tags: [`catalogue:${subdomain || 'preview'}`] }, headers: getInternalHeaders() };
  const response = await fetch(apiUrl.toString(), fetchOptions);
  if (!response.ok) throw new Error(`Catalogue request failed (${response.status})`);
  const data = await response.json();
  if (!data.success || !data.data?.pagination) throw new Error(data.message || 'Failed to fetch catalogue');
  return resolveMediaTree(data.data) as CataloguePageResult;
});

export const fetchProduct = cache(async (id: string, subdomain?: string, storeId?: string): Promise<Product> => {
  try {
    const apiUrl = withStoreId(`${getApiUrl(subdomain)}/products/${encodeURIComponent(id)}`, storeId);
    const isDev = process.env.NODE_ENV !== 'production';
    const fetchOptions: RequestInit = isDev
      ? { cache: 'no-store', headers: getInternalHeaders() }
      : { next: { revalidate: 300, tags: [`product:${id}`] }, headers: getInternalHeaders() };
    const res = await fetch(apiUrl, fetchOptions);
    if (!res.ok) throw new Error(`Product request failed (${res.status})`);
    const data = await res.json();
    if (!data.success || !data.product) throw new Error(data.message || `Failed to fetch product ${id}`);
    const product = resolveMediaTree(data.product) as Product;
    product.variants = (product.variants || []).map((variant: any) => ({
      ...variant,
      images: Array.isArray(variant.images) ? variant.images : Array.isArray(variant.options?.images) ? variant.options.images : [],
    }));
    return product;
  } catch (err) {
    console.error(`[storefront-api] Error fetching product ${id}:`, err);
    throw err;
  }
});

export async function fetchAnnouncements(subdomain?: string): Promise<Announcement[]> {
  try {
    const apiUrl = withStoreId(`${getApiUrl(subdomain)}/announcements`);
    const res = await fetch(apiUrl, { cache: 'no-store', headers: getInternalHeaders() });
    if (!res.ok) return [];
    const data = await res.json();
    if (!data.success) return [];
    return data.announcements || [];
  } catch (error) {
    return [];
  }
}

export async function fetchLegal(subdomain?: string): Promise<LegalPage[]> {
  try {
    const apiUrl = withStoreId(`${getApiUrl(subdomain)}/legal`);
    const res = await fetch(apiUrl, { cache: 'no-store', headers: getInternalHeaders() });
    if (!res.ok) return [];
    const data = await res.json();
    if (!data.success) return [];
    return data.legalPages || [];
  } catch (error) {
    return [];
  }
}

export async function fetchPages(subdomain?: string): Promise<StorePage[]> {
  try {
    const apiUrl = withStoreId(`${getApiUrl(subdomain)}/pages`);
    const res = await fetch(apiUrl, { cache: 'no-store', headers: getInternalHeaders() });
    if (!res.ok) return [];
    const data = await res.json();
    if (!data.success) return [];
    return data.pages || [];
  } catch (error) {
    return [];
  }
}

export async function fetchPageBySlug(slug: string, subdomain?: string): Promise<StorePage | null> {
  try {
    const apiUrl = withStoreId(`${getApiUrl(subdomain)}/pages/${slug}`);
    const res = await fetch(apiUrl, { cache: 'no-store', headers: getInternalHeaders() });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.success) return null;
    return data.page;
  } catch (error) {
    return null;
  }
}

export async function uploadReviewMedia(file: File, subdomain?: string): Promise<ProductReviewMedia> {
  const apiUrl = withStoreId(`${getApiUrl(subdomain)}/reviews/media`);
  const body = new FormData();
  body.append('file', file);
  const res = await fetch(apiUrl, { method: 'POST', body });
  const data = await res.json();
  if (!data.success || !data.url) throw new Error(data.message || 'Failed to upload review media');
  return { url: data.url, type: data.type === 'video' ? 'video' : 'image' };
}

export async function submitReview(review: {
  productId: string;
  userName: string;
  userEmail?: string;
  rating: number;
  title?: string;
  content: string;
  media?: ProductReviewMedia[];
}, subdomain?: string): Promise<{ message: string; review: Partial<ProductReview> }> {
  const apiUrl = withStoreId(`${getApiUrl(subdomain)}/reviews`);

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(review),
  });
  const data = await res.json();

  if (!data.success) throw new Error(data.message || 'Failed to submit review');
  return data;
}

// ─── Checkout API Endpoints ──────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
}

export interface AddressData {
  id: string;
  type: string;
  flatHouse: string;
  areaStreet: string;
  city: string;
  state: string;
  pincode: string;
  phone?: string;
  isDefault: boolean;
}

export interface UserData {
  id: string;
  phone: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  isVerified: boolean;
  addresses: AddressData[];
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
  variant?: string;
}

export interface OrderData {
  id: string;
  items: OrderItem[];
  totalAmount: number;
  status: string;
  paymentMethod?: string;
  createdAt: string;
}

// ─── User Services ─────────────────────────────────────────────────────────────

export async function getUserByPhone(phone: string): Promise<ApiResponse<UserData>> {
  return {
    success: true,
    data: {
      id: `user_${phone.replace(/\D/g, "")}`,
      phone,
      email: '',
      firstName: '',
      lastName: '',
      isVerified: true,
      addresses: [],
    },
  };
}

export async function createOrUpdateUser(data: {
  phone: string;
  email?: string;
  firstName?: string;
  lastName?: string;
}): Promise<ApiResponse<UserData>> {
  return {
    success: true,
    data: {
      id: `user_${data.phone.replace(/\D/g, "")}`,
      phone: data.phone,
      email: data.email,
      firstName: data.firstName,
      lastName: data.lastName,
      isVerified: true,
      addresses: [],
    },
  };
}

// ─── Address Services ─────────────────────────────────────────────────────────

export async function createAddress(data: {
  userId: string;
  type: string;
  flatHouse: string;
  areaStreet: string;
  city: string;
  state: string;
  pincode: string;
  phone?: string;
  isDefault: boolean;
}): Promise<ApiResponse<AddressData>> {
  return {
    success: true,
    data: {
      id: `addr_${Date.now()}`,
      ...data,
    },
  };
}

// ─── Order Services ────────────────────────────────────────────────────────────

export async function createOrder(data: {
  userId: string;
  items: OrderItem[];
  totalAmount: number;
  paymentMethod: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  shippingAddress?: AddressData;
}): Promise<ApiResponse<OrderData>> {
  const orderId = `ORD-${Date.now().toString(36).toUpperCase()}`;

  return {
    success: true,
    data: {
      id: orderId,
      items: data.items,
      totalAmount: data.totalAmount,
      status: data.paymentMethod === 'COD' ? 'COD_CONFIRMED' : 'PENDING',
      paymentMethod: data.paymentMethod,
      createdAt: new Date().toISOString(),
    },
  };
}

// ─── Checkout Session ────────────────────────────────────────────────────────

const CHECKOUT_SESSION_KEY = 'checkout_session';
const SESSION_DURATION_MS = 60 * 60 * 1000;

export function createCheckoutSession(phone: string): void {
  if (typeof window === 'undefined') return;

  const session = {
    phone,
    deviceId: crypto.randomUUID?.() || Math.random().toString(36),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
  };

  localStorage.setItem(CHECKOUT_SESSION_KEY, JSON.stringify(session));
}

export function validateCheckoutSession(): { valid: boolean; phone?: string } {
  if (typeof window === 'undefined') {
    return { valid: false };
  }

  try {
    const stored = localStorage.getItem(CHECKOUT_SESSION_KEY);
    if (!stored) {
      return { valid: false };
    }

    const session = JSON.parse(stored);
    const expiresAt = new Date(session.expiresAt);

    if (expiresAt < new Date()) {
      localStorage.removeItem(CHECKOUT_SESSION_KEY);
      return { valid: false };
    }

    return { valid: true, phone: session.phone };
  } catch {
    return { valid: false };
  }
}

export function deleteCheckoutSession(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(CHECKOUT_SESSION_KEY);
  }
}
