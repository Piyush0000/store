'use client';

import { useEffect, useMemo, useState } from 'react';
import { getUpsellQuote, type UpsellQuote, type UpsellQuoteItem } from '@/actions/upsell-actions';
import type { CartItem } from './CartProvider';

type SnapshotLine = UpsellQuoteItem & { price: number };

function expandCartForQuote(items: CartItem[]): SnapshotLine[] {
  const lines: SnapshotLine[] = [];
  for (const item of items) {
    if (item.type === 'BUNDLE' && Array.isArray(item.items) && item.items.length > 0) {
      for (const product of item.items) {
        lines.push({
          productId: product.id,
          quantity: Math.max(1, Number(item.quantity) || 1),
          isUpsell: false,
          isBundle: true,
          bundleKey: item.id,
          price: Number(product.price) || 0,
        });
      }
    } else {
      lines.push({
        productId: item.id,
        variantId: item.variantId,
        quantity: Math.max(1, Number(item.quantity) || 1),
        isUpsell: Boolean(item.isUpsell),
        isBundle: false,
        price: Number(item.price) || 0,
      });
    }
  }
  return lines;
}

/** Keep a quote tied to the exact cart that produced it. */
export function useUpsellQuote(items: CartItem[]) {
  const snapshot = useMemo(() => expandCartForQuote(items), [items]);
  const key = useMemo(() => JSON.stringify(snapshot), [snapshot]);
  const hasUpsell = useMemo(() => items.some((item) => item.isUpsell === true), [items]);
  const [state, setState] = useState<{ key: string; quote: UpsellQuote | null } | null>(null);

  useEffect(() => {
    if (!hasUpsell || snapshot.length === 0) return;
    let active = true;
    const payload: UpsellQuoteItem[] = snapshot.map(({ productId, variantId, quantity, isUpsell, isBundle, bundleKey }) => ({
      productId,
      variantId,
      quantity,
      isUpsell,
      ...(isBundle ? { isBundle: true, ...(bundleKey ? { bundleKey } : {}) } : {}),
    }));

    getUpsellQuote(payload).then((quote) => {
      if (!active) return;
      const matches = Boolean(
        quote &&
          quote.items.length === snapshot.length &&
          quote.items.every((line, index) => {
            const expected = snapshot[index];
            if (
              line.productId !== expected.productId ||
              (line.variantId || undefined) !== (expected.variantId || undefined) ||
              line.quantity !== expected.quantity ||
              line.isUpsell !== expected.isUpsell ||
              !Number.isFinite(line.unitPrice)
            ) {
              return false;
            }
            return expected.isBundle || Math.abs(line.unitPrice - expected.price) < 0.005;
          }),
      );
      setState({ key, quote: matches ? quote : null });
    });

    return () => {
      active = false;
    };
  }, [hasUpsell, key, snapshot]);

  return useMemo(() => {
    const resolved = hasUpsell && state?.key === key;
    return {
      hasUpsell,
      isLoading: hasUpsell && !resolved,
      quote: resolved ? state.quote : null,
    };
  }, [hasUpsell, key, state]);
}
