'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { X, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useCart } from './CartProvider';
import UpsellRecommendations from './UpsellRecommendations';
import { useUpsellQuote } from './useUpsellQuote';
import './CartDrawer.css';

export default function CartDrawer() {
  const { cartItems, isCartOpen, setIsCartOpen, removeFromCart, updateQuantity, cartTotal, clearCart, addToCart } = useCart();
  const { hasUpsell, isLoading: upsellQuoteLoading, quote } = useUpsellQuote(cartItems);
  const upsellDiscount = quote?.discountAmount || 0;
  const estimatedTotal = Math.max(0, cartTotal - upsellDiscount);
  const [isVisible, setIsVisible] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    if (isCartOpen) {
      setIsVisible(true);
      requestAnimationFrame(() => {
        setIsAnimating(true);
      });
    } else {
      setIsAnimating(false);
      const timer = setTimeout(() => setIsVisible(false), 300);
      return () => clearTimeout(timer);
    }
  }, [isCartOpen]);

  useEffect(() => {
    if (isCartOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isCartOpen]);

  if (!isVisible) return null;

  return (
    <>
      <div
        className={`cart-overlay ${isAnimating ? 'active' : ''}`}
        onClick={() => setIsCartOpen(false)}
      />
      <div className={`cart-drawer ${isAnimating ? 'open' : ''}`}>
        <div className="cart-drawer__header">
          <div className="cart-drawer__title">
            <ShoppingBag size={20} />
            <span>Your Cart ({cartItems.length})</span>
          </div>
          <button
            className="cart-drawer__close"
            onClick={() => setIsCartOpen(false)}
            aria-label="Close cart"
          >
            <X size={20} />
          </button>
        </div>

        <div className="cart-drawer__content">
          {cartItems.length === 0 ? (
            <div className="cart-drawer__empty">
              <ShoppingBag size={48} strokeWidth={1} />
              <p>Your cart is empty</p>
              <Link href="/catalogue" className="cart-drawer__browse-btn" onClick={() => setIsCartOpen(false)}>
                Continue Shopping
              </Link>
            </div>
          ) : (
            <>
              <ul className="cart-drawer__items">
                {cartItems.map((item) => (
                  <li key={`${item.id}-${item.variantId || JSON.stringify(item.variants || {})}-${Boolean(item.isUpsell)}`} className="cart-item">
                    <div className="cart-item__image">
                      <img
                        src={item.images?.[0] || 'https://via.placeholder.com/80'}
                        alt={item.name}
                        width={80}
                        height={80}
                        style={{ objectFit: 'cover' }}
                      />
                    </div>
                    <div className="cart-item__details">
                      {item.type === 'BUNDLE' ? (
                        <span className="cart-item__name">{item.name}</span>
                      ) : (
                        <Link
                          href={`/product/${item.id}`}
                          className="cart-item__name"
                          onClick={() => setIsCartOpen(false)}
                        >
                          {item.name}
                        </Link>
                      )}
                      {item.type === 'BUNDLE' && item.items && (
                        <p className="cart-item__bundle-products" style={{ fontSize: '0.75rem', color: '#666', marginTop: '4px' }}>
                          Includes: {item.items.map((i: any) => i.name).join(', ')}
                        </p>
                      )}
                      {item.variants && Object.keys(item.variants).length > 0 && (
                        <p className="cart-item__variants">
                          {Object.entries(item.variants).map(([key, value]) => (
                            <span key={key}>{key}: {value}</span>
                          ))}
                        </p>
                      )}
                      <div className="cart-item__bottom">
                        <div className="cart-item__quantity">
                          <button
                            onClick={() => updateQuantity(item.id, item.variants, item.quantity - 1, item.variantId, Boolean(item.isUpsell))}
                            disabled={item.quantity <= 1}
                            aria-label="Decrease quantity"
                          >
                            <Minus size={14} />
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.id, item.variants, item.quantity + 1, item.variantId, Boolean(item.isUpsell))}
                            aria-label="Increase quantity"
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                        <span className="cart-item__price">₹{(item.price * item.quantity).toLocaleString()}</span>
                      </div>
                    </div>
                    <button
                      className="cart-item__remove"
                      onClick={() => removeFromCart(item.id, item.variants, item.variantId, Boolean(item.isUpsell))}
                      aria-label="Remove item"
                    >
                      <X size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              <UpsellRecommendations
                placement="cart"
                variant="drawer"
                cartItems={cartItems}
                quote={quote}
                quoteLoading={upsellQuoteLoading}
                onAdd={(item, quantity, variants) => addToCart(item, quantity, variants, { openDrawer: false })}
              />
            </>
          )}
        </div>

        {cartItems.length > 0 && (
          <div className="cart-drawer__footer">
            <div className="cart-drawer__subtotal">
              <span>Subtotal</span>
              <span>₹{cartTotal.toLocaleString('en-IN')}</span>
            </div>
            {hasUpsell && upsellDiscount > 0 && (
              <>
                <div className="cart-drawer__subtotal" style={{ color: '#15803d', fontSize: '13px' }}>
                  <span>Recommended item savings</span>
                  <span style={{ fontSize: '14px', fontWeight: 600, color: '#15803d' }}>
                    −₹{upsellDiscount.toLocaleString('en-IN', { minimumFractionDigits: upsellDiscount % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="cart-drawer__subtotal">
                  <span>Estimated Total</span>
                  <span>
                    ₹{estimatedTotal.toLocaleString('en-IN', { minimumFractionDigits: estimatedTotal % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </>
            )}
            {hasUpsell && !upsellQuoteLoading && !quote && (
              <p role="status" style={{ fontSize: '12px', color: '#b45309', marginBottom: '8px' }}>
                Recommended item savings could not be checked right now.
              </p>
            )}
            <p className="cart-drawer__shipping">Shipping calculated at checkout</p>
            <Link href="/checkout" className="cart-drawer__checkout-btn" onClick={() => setIsCartOpen(false)}>
              Proceed to Checkout
            </Link>
            <Link href="/cart" className="cart-drawer__view-cart" onClick={() => setIsCartOpen(false)}>
              View Full Cart
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
