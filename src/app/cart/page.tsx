'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Trash2, ShoppingBag, Loader2 } from 'lucide-react';
import { useCart } from '@/components/CartProvider';
import { validateCouponAction } from '@/actions/coupon-actions';
import { getCartSession } from '@/actions/cart-actions';
import UpsellRecommendations from '@/components/UpsellRecommendations';
import { useUpsellQuote } from '@/components/useUpsellQuote';
import './cart.css';

function CartContent() {
  console.log('[PAGE:Cart] Rendering CartPage');

  const { cartItems, cartTotal, cartCount, addToCart, removeFromCart, updateQuantity, restoreCart, isHydrated } = useCart();
  const { hasUpsell, isLoading: upsellQuoteLoading, quote: upsellQuote } = useUpsellQuote(cartItems);
  console.log('[PAGE:Cart] Cart items:', cartItems.length);
  console.log('[PAGE:Cart] Cart total:', cartTotal);
  console.log('[PAGE:Cart] Cart count:', cartCount);

  const searchParams = useSearchParams();
  const recoveryId = searchParams.get('recovery') || searchParams.get('cartId');
  const [isRecovering, setIsRecovering] = useState(false);

  useEffect(() => {
    if (!recoveryId || !isHydrated) return;
    if (cartItems.length === 0) {
      let isMounted = true;
      setIsRecovering(true);
      getCartSession(recoveryId)
        .then((res) => {
          if (!isMounted) return;
          if (res.success && res.cart?.items) {
            const rawItems = Array.isArray(res.cart.items) ? res.cart.items : [];
            const mapped = rawItems.map((it: any) => ({
              id: it.id || it.productId || '',
              name: it.name || it.productName || it.title || 'Product',
              price: Number(it.price || 0),
              compareAtPrice: it.compareAtPrice ? Number(it.compareAtPrice) : undefined,
              quantity: Number(it.quantity || 1),
              images: it.images || (it.image ? [it.image] : []),
              variants: it.variants || {},
              variantId: it.variantId || undefined,
            }));
            if (mapped.length > 0) {
              restoreCart(mapped);
            }
          }
        })
        .finally(() => {
          if (isMounted) setIsRecovering(false);
        });

      return () => {
        isMounted = false;
      };
    }
  }, [recoveryId, isHydrated, cartItems.length, restoreCart]);

  // Coupon states
  const [couponInput, setCouponInput] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [discountAmount, setDiscountAmount] = useState(0);

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setIsApplyingCoupon(true);
    setCouponError(null);
    try {
      const result = await validateCouponAction(couponInput, cartTotal, cartItems);
      if (result.success && result.coupon) {
        setAppliedCoupon({ ...result.coupon, freeShipping: result.freeShipping });
        setDiscountAmount(result.discount || 0);
      } else {
        setCouponError(result.message || 'Invalid coupon code');
      }
    } catch (err: any) {
      setCouponError('Failed to validate coupon code. Please try again.');
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setDiscountAmount(0);
    setCouponInput('');
    setCouponError(null);
  };

  const upsellDiscount = upsellQuote?.discountAmount || 0;
  const isFreeShipping = Boolean(appliedCoupon?.type === 'FREE_SHIPPING' || appliedCoupon?.freeShipping || cartTotal > 499);
  const shippingAmount = isFreeShipping ? 0 : 49;
  const finalTotal = Math.max(0, cartTotal + shippingAmount - discountAmount - upsellDiscount);

  const formatPrice = (price: number) =>
    `₹${price.toLocaleString('en-IN', { minimumFractionDigits: price % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}`;

  if (isRecovering) {
    return (
      <div className="cart">
        <h1 className="cart__title">MY BAG</h1>
        <div className="cart__empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '4rem 1rem' }}>
          <Loader2 className="animate-spin" size={40} style={{ animation: 'spin 1s linear infinite' }} />
          <p className="cart__empty-title">Restoring your cart...</p>
        </div>
      </div>
    );
  }

  if (cartItems.length === 0) {
    console.log('[PAGE:Cart] Cart is empty, showing empty state');
    return (
      <div className="cart">
        <h1 className="cart__title">MY BAG</h1>
        <div className="cart__empty">
          <ShoppingBag size={64} strokeWidth={1} />
          <p className="cart__empty-title">Your bag is empty</p>
          <p className="cart__empty-subtitle">Looks like you haven't added anything yet</p>
          <Link href="/catalogue" className="cart__empty-btn">START SHOPPING</Link>
        </div>
      </div>
    );
  }

  console.log('[PAGE:Cart] Rendering', cartItems.length, 'items');
  console.log('[PAGE:Cart] Shipping:', shippingAmount === 0 ? 'FREE' : formatPrice(shippingAmount));
  console.log('[PAGE:Cart] Final total:', formatPrice(finalTotal > 0 ? finalTotal : 0));

  return (
    <div className="cart">
      <h1 className="cart__title">MY BAG</h1>
      <p className="cart__subtitle">{cartCount} {cartCount === 1 ? 'item' : 'items'}</p>

      <div className="cart__layout">
        <div className="cart__main" style={{ minWidth: 0 }}>
          <div className="cart__items">
            {cartItems.map((item) => (
              <div key={`${item.id}-${item.variantId || JSON.stringify(item.variants || {})}-${Boolean(item.isUpsell)}`} className="cart__item">
                <div className="cart__item-image">
                  <img src={item.images?.[0] || 'https://via.placeholder.com/120'} alt={item.name} />
                </div>

                <div className="cart__item-details">
                  <h3 className="cart__item-name">{item.name}</h3>
                  {item.type === 'BUNDLE' && item.items && (
                    <p className="cart__item-bundle-products" style={{ fontSize: '0.8rem', color: '#666', marginTop: '4px' }}>
                      Includes: {item.items.map((i: any) => i.name).join(', ')}
                    </p>
                  )}
                  {item.variants && Object.keys(item.variants).length > 0 && (
                    <p className="cart__item-variants">
                      {Object.entries(item.variants).map(([key, val]) => `${key}: ${val}`).join(' | ')}
                    </p>
                  )}
                  <p className="cart__item-price">{formatPrice(item.price)}</p>

                  <div className="cart__item-controls">
                    <div className="cart__quantity">
                      <button
                        className="cart__quantity-btn"
                        onClick={() => {
                          console.log('[PAGE:Cart] Decrement quantity for:', item.id);
                          updateQuantity(item.id, item.variants, item.quantity - 1, item.variantId, Boolean(item.isUpsell));
                        }}
                      >
                        −
                      </button>
                      <span className="cart__quantity-value">{item.quantity}</span>
                      <button
                        className="cart__quantity-btn"
                        onClick={() => {
                          console.log('[PAGE:Cart] Increment quantity for:', item.id);
                          updateQuantity(item.id, item.variants, item.quantity + 1, item.variantId, Boolean(item.isUpsell));
                        }}
                      >
                        +
                      </button>
                    </div>

                    <button
                      className="cart__item-remove"
                      onClick={() => {
                        console.log('[PAGE:Cart] Remove item:', item.id);
                        removeFromCart(item.id, item.variants, item.variantId, Boolean(item.isUpsell));
                      }}
                      aria-label="Remove item"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>

                <div className="cart__item-subtotal">
                  <span>Subtotal</span>
                  <span className="cart__item-subtotal-price">{formatPrice(item.price * item.quantity)}</span>
                </div>
              </div>
            ))}
          </div>

          <UpsellRecommendations
            placement="cart"
            variant="cart"
            cartItems={cartItems}
            quote={upsellQuote}
            quoteLoading={upsellQuoteLoading}
            onAdd={(item, quantity, variants) => addToCart(item, quantity, variants, { openDrawer: false })}
          />
        </div>

        <div className="cart__summary">
          <h2 className="cart__summary-title">ORDER SUMMARY</h2>

          <div className="cart__summary-row">
            <span>Subtotal</span>
            <span>{formatPrice(cartTotal)}</span>
          </div>

          {appliedCoupon && (
            <div className="cart__summary-row cart__summary-row--discount">
              <span>Discount ({appliedCoupon.code})</span>
              <span>-{formatPrice(discountAmount)}</span>
            </div>
          )}

          {upsellDiscount > 0 && (
            <div className="cart__summary-row cart__summary-row--discount">
              <span>Recommended item savings</span>
              <span>-{formatPrice(upsellDiscount)}</span>
            </div>
          )}

          {hasUpsell && !upsellQuoteLoading && !upsellQuote && (
            <p className="cart__promo-error" role="status" style={{ marginTop: '4px', marginBottom: '8px' }}>
              Recommended item savings could not be checked right now.
            </p>
          )}

          <div className="cart__summary-row cart__summary-row--shipping">
            <span>Shipping</span>
            <span>{shippingAmount === 0 ? 'FREE' : formatPrice(shippingAmount)}</span>
          </div>

          <div className="cart__summary-divider" />

          {!appliedCoupon ? (
            <>
              <div className="cart__promo-input">
                <input
                  type="text"
                  placeholder="Promo code"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  disabled={isApplyingCoupon}
                />
                <button
                  className="cart__promo-btn"
                  onClick={handleApplyCoupon}
                  disabled={isApplyingCoupon || !couponInput.trim()}
                >
                  {isApplyingCoupon ? '...' : 'APPLY'}
                </button>
              </div>
              {couponError && <p className="cart__promo-error">{couponError}</p>}
            </>
          ) : (
            <div className="cart__promo-applied-info">
              <div>
                <span className="cart__promo-applied-code">{appliedCoupon.code}</span>
                <p className="cart__promo-success">Coupon applied successfully!</p>
              </div>
              <button className="cart__promo-remove-btn" onClick={handleRemoveCoupon}>
                REMOVE
              </button>
            </div>
          )}

          <Link href="/catalogue" className="cart__continue-btn">
            CONTINUE SHOPPING
          </Link>

          <div className="cart__mobile-sticky-bottom">
            <div className="cart__summary-row cart__summary-row--total">
              <span>Total</span>
              <span>{formatPrice(finalTotal > 0 ? finalTotal : 0)}</span>
            </div>

            <Link
              href={appliedCoupon ? `/checkout?coupon=${encodeURIComponent(appliedCoupon.code)}` : '/checkout'}
              className="cart__checkout-btn"
            >
              PROCEED TO CHECKOUT
            </Link>

            <div className="cart__powered-by-wrapper">
              <div className="cart__powered-by">
                <span className="cart__powered-by-text">Powered by</span>
                <img src="/evoc-logo.png" alt="EvocLabs" className="cart__evoc-logo" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CartPage() {
  return (
    <Suspense
      fallback={
        <div className="cart">
          <h1 className="cart__title">MY BAG</h1>
          <div className="cart__empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '4rem 1rem' }}>
            <Loader2 className="animate-spin" size={40} style={{ animation: 'spin 1s linear infinite' }} />
            <p className="cart__empty-title">Loading bag...</p>
          </div>
        </div>
      }
    >
      <CartContent />
    </Suspense>
  );
}
