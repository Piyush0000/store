'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { getUpsellOffer, type UpsellQuote } from '@/actions/upsell-actions';
import { resolveMediaUrl } from '@/lib/media';
import { variantImages, variantSelection, type ProductWithVariants } from '@/lib/product-variants';
import type { CartItem } from './CartProvider';
import VariantPicker from './VariantPicker';
import './UpsellRecommendations.css';

type UpsellProduct = ProductWithVariants & { stock?: number };
type UpsellOffer = {
  title: string;
  showInCart: boolean;
  showInCheckout: boolean;
  discountPercent: number;
  maxDiscountedQty?: number;
  products: UpsellProduct[];
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const formatInr = (value: number) =>
  `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: value % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;

function getDisplayPrice(product: UpsellProduct): number {
  const firstInStockVariant = Array.isArray(product.variants)
    ? product.variants.find((v) => Number(v.stock) > 0) || product.variants[0]
    : undefined;
  return Number(firstInStockVariant?.price ?? product.price) || 0;
}

function getOfferSlotStatus(
  cartItems: CartItem[],
  offer: UpsellOffer | null,
  discountPercent: number,
  maxDiscountedQty: number,
  quote?: UpsellQuote | null,
  quoteLoading?: boolean,
): { text: string; tone: 'unlocked' | 'capped' | 'neutral' } | null {
  if (!offer || discountPercent <= 0 || maxDiscountedQty <= 0) {
    return null;
  }

  const hasUpsellInCart = cartItems.some((item) => item.isUpsell === true);
  let remainingSlots: number | null = null;
  let discountedCount = 0;

  if (!hasUpsellInCart) {
    const baseUnits = cartItems.reduce(
      (sum, item) => sum + (item.isUpsell ? 0 : Math.max(1, Number(item.quantity) || 1)),
      0,
    );
    remainingSlots = baseUnits * maxDiscountedQty;
  } else if (quote && typeof quote.remainingDiscountSlots === 'number') {
    remainingSlots = quote.remainingDiscountSlots;
    discountedCount = Number(quote.discountedUpsellUnits) || 0;
  } else if (quoteLoading || quote) {
    const offerProductIds = new Set(offer.products.map((p) => p.id));
    let baseUnits = 0;
    let upsellUnits = 0;
    for (const item of cartItems) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      if (item.isUpsell) {
        if (item.type !== 'BUNDLE' && offerProductIds.has(item.id)) upsellUnits += qty;
      } else {
        baseUnits += qty;
      }
    }
    discountedCount =
      baseUnits > 0
        ? Math.min(upsellUnits, Math.floor((maxDiscountedQty * (baseUnits + upsellUnits)) / (1 + maxDiscountedQty)))
        : 0;
    remainingSlots =
      baseUnits > 0
        ? Math.max(0, (baseUnits + upsellUnits - discountedCount) * maxDiscountedQty - discountedCount)
        : 0;
  }

  if (remainingSlots === null) {
    return {
      tone: 'neutral',
      text: `Applies to ${maxDiscountedQty} per cart item (lowest-priced ${maxDiscountedQty === 1 ? 'product' : 'products'})`,
    };
  }

  if (remainingSlots > 0) {
    const noun = remainingSlots === 1 ? 'add-on' : 'add-ons';
    const more = discountedCount > 0 ? 'more ' : '';
    return {
      tone: 'unlocked',
      text: `You've unlocked ${remainingSlots} ${more}discounted ${noun} at ${discountPercent}% off`,
    };
  }

  if (discountedCount > 0) {
    const target = discountedCount === 1 ? 'your lowest-priced add-on' : `your ${discountedCount} lowest-priced add-ons`;
    return {
      tone: 'capped',
      text: `Discount applied to ${target} — add 1 more item to unlock another discounted pick`,
    };
  }

  return {
    tone: 'capped',
    text: `Add 1 item to unlock a discounted add-on at ${discountPercent}% off`,
  };
}

export default function UpsellRecommendations({
  placement,
  variant = placement,
  cartItems,
  quote,
  quoteLoading,
  onAdd,
}: {
  placement: 'cart' | 'checkout';
  variant?: 'drawer' | 'cart' | 'checkout';
  cartItems: CartItem[];
  quote?: UpsellQuote | null;
  quoteLoading?: boolean;
  onAdd: (item: Omit<CartItem, 'quantity'>, quantity: number, variants?: Record<string, string>) => void;
}) {
  const [offer, setOffer] = useState<UpsellOffer | null>(null);
  const [picking, setPicking] = useState<UpsellProduct | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [scrollPos, setScrollPos] = useState({ left: 0, max: 0, visible: 1 });

  useEffect(() => {
    let active = true;
    getUpsellOffer().then((value) => {
      if (active) setOffer(value);
    });
    return () => {
      active = false;
    };
  }, []);

  const existingIds = useMemo(
    () =>
      new Set(
        cartItems.flatMap((item) =>
          item.type === 'BUNDLE'
            ? item.items?.map((product) => product.id) || item.productIds || []
            : [item.id],
        ),
      ),
    [cartItems],
  );

  const isEnabledForPlacement = Boolean(
    cartItems.length && offer && (placement === 'cart' ? offer.showInCart : offer.showInCheckout),
  );
  const products = useMemo(
    () => (isEnabledForPlacement && offer ? offer.products.filter((product) => !existingIds.has(product.id)) : []),
    [isEnabledForPlacement, offer, existingIds],
  );

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = Math.max(0, track.scrollWidth - track.clientWidth);
    setScrollPos({
      left: Math.min(track.scrollLeft, max),
      max,
      visible: track.scrollWidth ? track.clientWidth / track.scrollWidth : 1,
    });
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [measure, products.length]);

  if (!isEnabledForPlacement || !offer || !products.length) {
    return null;
  }

  const discountPercent = Math.max(0, Math.min(99, Number(offer.discountPercent) || 0));
  const maxDiscountedQty = Math.max(0, Number(offer.maxDiscountedQty) || 0);
  const slotStatus = getOfferSlotStatus(cartItems, offer, discountPercent, maxDiscountedQty, quote, quoteLoading);

  function addProduct(product: UpsellProduct, index?: number, quantity = 1) {
    const selectedVariant = index === undefined ? undefined : product.variants?.[index];
    const image = [...(selectedVariant ? variantImages(selectedVariant) : []), ...(product.images || [])][0];
    const unitPrice = Number(selectedVariant?.price ?? product.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return;

    onAdd(
      {
        id: product.id,
        name: product.name,
        price: unitPrice,
        variantId: selectedVariant?.id,
        isUpsell: discountPercent > 0,
        images: image ? [resolveMediaUrl(image)] : [],
      },
      quantity,
      selectedVariant && index !== undefined ? variantSelection(product, selectedVariant, index) : undefined,
    );

    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((current) => (current === product.id ? null : current));
    }, 1200);
  }

  const move = (direction: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * Math.max(124, track.clientWidth * 0.8), behavior: 'smooth' });
  };

  const indicatorWidth = Math.min(100, scrollPos.visible * 100);
  const indicatorLeft = scrollPos.max ? (scrollPos.left / scrollPos.max) * (100 - indicatorWidth) : 0;
  const hasOverflow = scrollPos.max > 2;
  const heading = offer.title?.trim() || 'Products you may like';

  return (
    <section
      className={`upsell-recommendations upsell-recommendations--${variant}`}
      aria-label={heading}
    >
      <div className="upsell-recommendations__header">
        <div className="upsell-recommendations__heading">
          <span className="upsell-recommendations__icon" aria-hidden="true">
            <Sparkles size={14} />
          </span>
          <h3>{heading}</h3>
        </div>
        {discountPercent > 0 && (
          <span className="upsell-recommendations__badge">Save {discountPercent}%</span>
        )}
      </div>

      {slotStatus && (
        <p className={`upsell-recommendations__note upsell-recommendations__note--${slotStatus.tone}`} role="status">
          {slotStatus.text}
        </p>
      )}

      <div
        ref={trackRef}
        className="upsell-recommendations__list"
        data-lenis-prevent
        onScroll={measure}
      >
        {products.map((product) => {
          const basePrice = getDisplayPrice(product);
          const discountedPrice =
            discountPercent > 0 ? round2(basePrice * (1 - discountPercent / 100)) : basePrice;
          const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
          const isAdded = justAddedId === product.id;

          return (
            <article key={product.id} className="upsell-recommendations__item">
              <div className="upsell-recommendations__thumb">
                {product.images?.[0] ? (
                  <img src={resolveMediaUrl(product.images[0])} alt={product.name} loading="lazy" />
                ) : (
                  <span className="upsell-recommendations__thumb-fallback" aria-hidden="true" />
                )}
              </div>

              <div className="upsell-recommendations__details">
                <span className="upsell-recommendations__name">{product.name}</span>
                <div className="upsell-recommendations__price-row">
                  <strong className="upsell-recommendations__price">{formatInr(discountedPrice)}</strong>
                  {discountPercent > 0 && (
                    <span className="upsell-recommendations__compare">{formatInr(basePrice)}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                className={`upsell-recommendations__btn${isAdded ? ' is-added' : ''}`}
                onClick={() => (hasVariants ? setPicking(product) : addProduct(product))}
                aria-label={hasVariants ? `Choose option for ${product.name}` : `Add ${product.name}`}
              >
                {isAdded ? (
                  <>
                    <Check size={13} aria-hidden="true" />
                    <span>Added</span>
                  </>
                ) : (
                  <>
                    <Plus size={13} aria-hidden="true" />
                    <span>{hasVariants ? 'Select' : 'Add'}</span>
                  </>
                )}
              </button>
            </article>
          );
        })}
      </div>

      {hasOverflow && (
        <div className="upsell-recommendations__scroll-controls" aria-label="Browse recommended products">
          <button
            type="button"
            onClick={() => move(-1)}
            disabled={scrollPos.left <= 1}
            aria-label="Previous recommendations"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="upsell-recommendations__scroll-progress" aria-hidden="true">
            <span style={{ width: `${indicatorWidth}%`, left: `${indicatorLeft}%` }} />
          </div>
          <button
            type="button"
            onClick={() => move(1)}
            disabled={scrollPos.left >= scrollPos.max - 1}
            aria-label="Next recommendations"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {picking && (
        <VariantPicker
          product={picking}
          onClose={() => setPicking(null)}
          onAdd={(index, quantity) => addProduct(picking, index, quantity)}
        />
      )}
    </section>
  );
}
