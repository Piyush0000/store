type CartLineIdentity = {
  id: string;
  variantId?: string;
  variants?: Record<string, string>;
  isUpsell?: boolean;
};

const selectionKey = (variants: Record<string, string>) =>
  JSON.stringify(Object.entries(variants).sort(([left], [right]) => left.localeCompare(right)));

// Discounted and regular quantities must remain distinct, even for the same variant.
export function sameCartLine(item: CartLineIdentity, id: string, variants: Record<string, string>, variantId?: string, isUpsell = false) {
  return item.id === id && item.variantId === variantId &&
    Boolean(item.isUpsell) === isUpsell && selectionKey(item.variants || {}) === selectionKey(variants);
}
