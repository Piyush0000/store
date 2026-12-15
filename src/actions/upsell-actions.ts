'use server';

import { getServerSubdomain } from '@/lib/server-utils';
import { getApiBase } from '@/lib/config';

/** Fetch only the public offer for the current storefront; fail closed. */
export async function getUpsellOffer() {
  try {
    const subdomain = await getServerSubdomain();
    if (!subdomain) return null;
    const root = getApiBase().replace(/\/storefront\/public\/?$/, '');
    const response = await fetch(`${root}/upsells/public/${encodeURIComponent(subdomain)}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const offer = await response.json();
    if (!offer?.enabled || !Array.isArray(offer.products)) return null;
    return {
      ...offer,
      discountPercent: Number(offer.discountPercent) || 0,
    };
  } catch {
    return null;
  }
}

export type UpsellQuoteItem = {
  productId: string;
  variantId?: string;
  quantity: number;
  isUpsell: boolean;
  isBundle?: boolean;
  bundleKey?: string;
};

export type UpsellQuote = {
  items: Array<UpsellQuoteItem & { unitPrice: number; lineSubtotal: number; discountAmount: number }>;
  subtotal: number;
  discountAmount: number;
  total: number;
  discountPercent?: number;
  maxDiscountedQty?: number;
  discountedUpsellUnits?: number;
  remainingDiscountSlots?: number | null;
};

/** Recalculate using the merchant's current offer and backend product prices. */
export async function getUpsellQuote(items: UpsellQuoteItem[]): Promise<UpsellQuote | null> {
  try {
    if (!Array.isArray(items) || items.length === 0) return null;
    const subdomain = await getServerSubdomain();
    if (!subdomain) return null;
    const root = getApiBase().replace(/\/storefront\/public\/?$/, '');
    const response = await fetch(`${root}/upsells/public/${encodeURIComponent(subdomain)}/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const quote = await response.json();
    if (
      !Array.isArray(quote?.items) ||
      quote.items.length !== items.length ||
      !Number.isFinite(quote.subtotal) ||
      !Number.isFinite(quote.discountAmount) ||
      !Number.isFinite(quote.total)
    ) {
      return null;
    }
    return quote as UpsellQuote;
  } catch {
    return null;
  }
}

/** Recheck price and eligibility immediately before creating an order with upsell items. */
export async function validateUpsellItems(
  items: Array<UpsellQuoteItem & { price: number }>,
): Promise<UpsellQuote | null> {
  const quote = await getUpsellQuote(
    items.map(({ productId, variantId, quantity, isUpsell, isBundle, bundleKey }) => ({
      productId,
      variantId,
      quantity,
      isUpsell,
      ...(isBundle ? { isBundle: true, ...(bundleKey ? { bundleKey } : {}) } : {}),
    })),
  );
  if (!quote || quote.items.length !== items.length) return null;

  for (let i = 0; i < items.length; i++) {
    const line = quote.items[i];
    const item = items[i];
    if (
      line.productId !== item.productId ||
      (line.variantId || undefined) !== (item.variantId || undefined) ||
      line.quantity !== item.quantity ||
      line.isUpsell !== item.isUpsell ||
      !Number.isFinite(line.unitPrice) ||
      !Number.isFinite(item.price)
    ) {
      return null;
    }
    // Enforce exact unit price match on all non-bundle items (especially upsell items).
    if (!item.isBundle && Math.abs(line.unitPrice - item.price) > 0.005) {
      return null;
    }
  }
  return quote;
}
