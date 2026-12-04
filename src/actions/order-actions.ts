'use server';

import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { getServerSubdomain, getServerStoreId } from '@/lib/server-utils';
import { fetchStorefront } from '@/lib/api';
import { getStoreContext, getCheckoutSettings } from '@/lib/store-context';
import { splitPartialPayment, type PartialPaymentConfig } from '@/lib/partial-payment';
import { validateUpsellItems } from '@/actions/upsell-actions';

const addressSchema = z.object({
  type: z.string(),
  flatHouse: z.string(),
  areaStreet: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  phone: z.string().optional(),
  isDefault: z.boolean().optional(),
});

// areaStreet is empty when the customer enters a single full address
function formatStreet(address: { flatHouse: string; areaStreet: string }): string {
  return [address.flatHouse, address.areaStreet].filter(Boolean).join(', ');
}

export async function getStorefrontCodFee(): Promise<number> {
  const { settings } = await getCheckoutSettings();
  return settings?.codFee ?? 0;
}

export async function getStorefrontShippingFee(): Promise<{
  shippingFee: number;
  freeShippingThreshold: number;
  shippingLabel: string;
  enabled: boolean;
}> {
  try {
    const { settings, shippingSettings } = await getCheckoutSettings();
    const ship = (shippingSettings as any) || {};
    const shippingFee = Number(ship.shippingFee ?? (settings as any)?.shippingFee ?? 0);
    const freeShippingThreshold = Number(ship.freeShippingThreshold ?? (settings as any)?.freeShippingThreshold ?? 0);
    const shippingLabel = ship.shippingLabel || 'Shipment Fee';
    const enabled = ship.enabled !== false;

    return {
      shippingFee,
      freeShippingThreshold,
      shippingLabel,
      enabled,
    };
  } catch (error) {
    console.error('Error fetching storefront shipping fee:', error);
    return {
      shippingFee: 0,
      freeShippingThreshold: 0,
      shippingLabel: 'Shipment Fee',
      enabled: false,
    };
  }
}

export async function createAddress(userId: string, data: z.infer<typeof addressSchema>) {
  try {
    const address = await prisma.address.create({
      data: { ...data, userId },
    });
    return { success: true, data: address };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function updateAddress(id: string, data: Partial<z.infer<typeof addressSchema>>) {
  try {
    const address = await prisma.address.update({ where: { id }, data });
    return { success: true, data: address };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

const orderItemInputSchema = z.object({
  productId: z.string(),
  name: z.string(),
  price: z.number(),
  quantity: z.number(),
  image: z.string().optional(),
  variant: z.string().optional(),
  variantId: z.string().optional(),
  isUpsell: z.boolean().optional(),
});

const orderInputSchema = z.object({
  userId: z.string(),
  storeId: z.string().optional(),
  items: z.array(orderItemInputSchema),
  totalAmount: z.number(),
  subtotal: z.number().optional(),
  tax: z.number().optional(),
  shipping: z.number().optional(),
  paymentMethod: z.enum(['COD', 'PAYU', 'RAZORPAY', 'CASHFREE', 'PARTIAL']),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().optional(),
  shippingAddress: z.object({
    flatHouse: z.string(),
    areaStreet: z.string(),
    city: z.string(),
    state: z.string(),
    pincode: z.string(),
  }),
  payuTxnId: z.string().optional(),
  couponCode: z.string().optional(),
  discountAmount: z.number().optional(),
  preGatewayDiscountAmount: z.number().optional(),
  orderNumber: z.string().optional(),
  existingOrderId: z.string().optional(),
});

function getCodFailureMessage(responseBody: string, status: number): string {
  const fallbackMessage = `Order could not be placed (HTTP ${status}).`;

  try {
    const parsed = JSON.parse(responseBody);
    let message = fallbackMessage;
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].message) {
      message = parsed[0].message;
    } else if (parsed && typeof parsed === 'object' && parsed.message) {
      message = parsed.message;
    }

    if (/insufficient product stock/i.test(message)) {
      return 'Sorry, this item is out of stock right now. Please reduce the quantity or choose a different item.';
    }

    return message;
  } catch {
    if (/insufficient product stock/i.test(responseBody)) {
      return 'Sorry, this item is out of stock right now. Please reduce the quantity or choose a different item.';
    }

    return fallbackMessage;
  }
}

function generateOrderNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ORD-${timestamp}-${random}`;
}

function getApiBase(): string {
  const apiBase = process.env.INTERNAL_API_BASE || process.env.NEXT_PUBLIC_API_BASE;
  if (!apiBase) {
    throw new Error('NEXT_PUBLIC_API_BASE is not configured in environment variables');
  }
  return apiBase.replace(/\/+$/, '');
}

type SyncableOrder = {
  id: string;
  orderNumber: string;
  customerEmail: string;
  shippingAddress?: any;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  status?: string | null;
  fulfillmentStatus?: string | null;
};

const TERMINAL_LOCAL_STATUSES = new Set(['CANCELLED', 'REFUNDED', 'FAILED', 'DELIVERED']);

function needsBackendOrderSync(order: {
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  status?: string | null;
  orderNumber?: string | null;
  customerEmail?: string | null;
  shippingAddress?: any;
}): boolean {
  const localPaymentStatus = String(order.paymentStatus || '').toUpperCase();
  const localStatus = String(order.status || '').toUpperCase();
  const hasOwnerIdentity = Boolean(order.customerEmail || order.shippingAddress?.phone);
  if (!order.orderNumber || !hasOwnerIdentity) {
    return false;
  }
  const method = String(order.paymentMethod || '').toUpperCase();
  const pendingOnline = method !== 'COD' && localPaymentStatus === 'PENDING' && localStatus !== 'CANCELLED';
  const nonTerminalOrder = !TERMINAL_LOCAL_STATUSES.has(localStatus);
  return pendingOnline || nonTerminalOrder;
}

async function applyRemoteOrderState<T extends SyncableOrder>(
  order: T,
  remoteOrder: {
    status?: string | null;
    paymentStatus?: string | null;
    fulfillmentStatus?: string | null;
  } | null | undefined,
): Promise<T> {
  if (!remoteOrder) return order;

  const localStatus = String(order.status || '').toUpperCase();
  const localPayment = String(order.paymentStatus || '').toUpperCase();
  const localFulfillment = String(order.fulfillmentStatus || 'UNFULFILLED').toUpperCase();

  const remoteStatus = String(remoteOrder.status || '').toUpperCase();
  const remotePayment = String(remoteOrder.paymentStatus || '').toUpperCase();
  const remoteFulfillment = remoteOrder.fulfillmentStatus ? String(remoteOrder.fulfillmentStatus).toUpperCase() : localFulfillment;

  let nextStatus = localStatus || 'PENDING';
  let nextPayment = localPayment || 'PENDING';
  const nextFulfillment = remoteFulfillment || localFulfillment || 'UNFULFILLED';

  if (remoteStatus === 'CANCELLED' || remotePayment === 'REFUNDED') {
    nextStatus = remoteStatus === 'CANCELLED' ? 'CANCELLED' : (localStatus === 'CANCELLED' ? 'CANCELLED' : remoteStatus || 'CANCELLED');
    if (remotePayment === 'REFUNDED' || remotePayment === 'PAID' || remotePayment === 'FAILED') {
      nextPayment = remotePayment;
    } else if (localPayment === 'PENDING') {
      nextPayment = 'FAILED';
    }
  } else if (localStatus === 'CANCELLED') {
    // Do not un-cancel a locally cancelled attempt back to PENDING/CONFIRMED; only record if gateway actually captured payment.
    if (remotePayment === 'PAID' && localPayment !== 'PAID') {
      nextPayment = 'PAID';
    }
  } else {
    if (remotePayment === 'PAID' || remotePayment === 'REFUNDED' || remotePayment === 'FAILED') {
      nextPayment = remotePayment;
    }
    if (remoteStatus && remoteStatus !== 'PENDING') {
      nextStatus = remoteStatus;
    } else if (nextPayment === 'PAID' && nextStatus === 'PENDING') {
      nextStatus = 'CONFIRMED';
    }
  }

  if (
    nextStatus === localStatus &&
    nextPayment === localPayment &&
    nextFulfillment === localFulfillment
  ) {
    return order;
  }

  const updated = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: nextStatus,
      paymentStatus: nextPayment,
      fulfillmentStatus: nextFulfillment,
    },
    include: { items: true },
  });

  return updated as unknown as T;
}

/**
 * Reconciles a single storefront order with Orbit backend's authoritative state
 * (payment confirmation, merchant/customer cancellations, refunds, and fulfillment progress).
 */
async function syncPendingOrderWithBackend<T extends SyncableOrder>(order: T): Promise<T> {
  try {
    if (!needsBackendOrderSync(order)) {
      return order;
    }

    const apiBase = getApiBase();
    const lookupUrl = `${apiBase.replace('/storefront/public', '/orders')}/lookup`;
    const response = await fetch(lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: order.orderNumber,
        email: order.customerEmail,
        phone: (order.shippingAddress as any)?.phone || '',
      }),
      cache: 'no-store',
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(3000) : undefined,
    });

    if (!response.ok) {
      return order;
    }

    const payload = await response.json().catch(() => null);
    return await applyRemoteOrderState(order, payload?.order);
  } catch (err: any) {
    console.warn(`[syncPendingOrderWithBackend] Non-blocking sync warning for ${order?.id}:`, err?.message || err);
    return order;
  }
}

async function reconcileRecentPendingOrders<T extends SyncableOrder>(orders: T[]): Promise<T[]> {
  const candidates = orders.filter((o) => needsBackendOrderSync(o)).slice(0, 15);
  if (candidates.length === 0) {
    return orders;
  }

  try {
    const apiBase = getApiBase();
    const ordersBaseUrl = apiBase.replace('/storefront/public', '/orders');
    const batchRes = await fetch(`${ordersBaseUrl}/lookup-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orders: candidates.map((o) => ({
          orderNumber: o.orderNumber,
          email: o.customerEmail,
          phone: (o.shippingAddress as any)?.phone || '',
        })),
      }),
      cache: 'no-store',
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(3500) : undefined,
    });

    if (batchRes.ok) {
      const payload = await batchRes.json().catch(() => null);
      const remoteList = Array.isArray(payload?.orders) ? payload.orders : [];
      const remoteByNumber = new Map<string, any>(
        remoteList.map((r: any) => [String(r.orderNumber), r]),
      );
      const updated = await Promise.all(
        candidates.map((o) => applyRemoteOrderState(o, remoteByNumber.get(o.orderNumber))),
      );
      const byId = new Map(updated.map((o) => [o.id, o]));
      return orders.map((o) => byId.get(o.id) ?? o);
    }

    // Backwards-compatible fallback when backend hasn't deployed /lookup-batch yet
    if (batchRes.status !== 404 && batchRes.status !== 405) {
      return orders;
    }
  } catch (err: any) {
    console.warn('[reconcileRecentPendingOrders] Batch lookup fallback warning:', err?.message || err);
  }

  const reconciled = await Promise.all(candidates.slice(0, 5).map((o) => syncPendingOrderWithBackend(o)));
  const reconciledById = new Map(reconciled.map((o) => [o.id, o]));
  return orders.map((o) => reconciledById.get(o.id) ?? o);
}

export async function validateCartStock(items: { productId: string; quantity: number; variantId?: string; variant?: string; name?: string }[]) {
  try {
    const subdomain = await getServerSubdomain();
    const apiBase = getApiBase();
    const stockCheckUrl = `${apiBase}/${encodeURIComponent(subdomain)}/validate-stock`;
    const res = await fetch(stockCheckUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) {
      return { success: true, valid: true };
    }
    const data = await res.json();
    return {
      success: true,
      valid: data.valid !== false,
      message: data.message,
    };
  } catch (err: any) {
    console.warn('[validateCartStock] Error:', err.message);
    return { success: true, valid: true };
  }
}

export async function createOrder(data: z.infer<typeof orderInputSchema>) {
  try {
    const { shippingAddress, ...orderData } = data;

    let storeId = orderData.storeId;
    const subdomain = await getServerSubdomain();
    if (!storeId) {
      const ctx = await getStoreContext();
      storeId = ctx.storeId;
    }

    if (!storeId) {
      return { success: false, message: 'Store not found or store ID could not be resolved' };
    }

    let verifiedUpsellDiscount = 0;
    let verifiedItems = orderData.items;
    if (orderData.items.some((item) => item.isUpsell)) {
      const upsellQuote = await validateUpsellItems(
        orderData.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          isUpsell: Boolean(item.isUpsell),
          isBundle: Boolean(item.variant?.startsWith('Bundle:')),
          bundleKey: item.variant?.startsWith('Bundle:') ? item.variant : undefined,
          price: Number(item.price),
        })),
      );
      if (!upsellQuote) {
        return {
          success: false,
          message: 'Unable to verify the recommended item offer. Please refresh your cart and try again.',
        };
      }
      verifiedUpsellDiscount = upsellQuote.discountAmount;
      verifiedItems = orderData.items.map((item, idx) =>
        item.isUpsell
          ? { ...item, price: upsellQuote.items[idx].unitPrice }
          : item,
      );
    }

    // Pre-flight stock check against Orbit backend
    try {
      const apiBase = getApiBase();
      const stockCheckUrl = `${apiBase}/${encodeURIComponent(subdomain)}/validate-stock`;
      const stockRes = await fetch(stockCheckUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: verifiedItems }),
      });
      if (stockRes.ok) {
        const stockData = await stockRes.json();
        if (stockData && stockData.valid === false) {
          return {
            success: false,
            message: stockData.message || 'One or more items in your cart are currently out of stock.',
          };
        }
      }
    } catch (stockErr: any) {
      console.warn('[createOrder] Stock pre-validation error (continuing):', stockErr.message);
    }

    let totalAmount = orderData.totalAmount;
    let recordedDiscountAmount = orderData.discountAmount;
    let partialRecord: {
      prepaidAmount: number;
      codDue: number;
      mode: PartialPaymentConfig["mode"];
      value: number;
      discountMode?: PartialPaymentConfig["discountMode"];
      discountValue?: number;
      discountAmount?: number;
    } | null = null;

    if (orderData.paymentMethod === 'PARTIAL') {
      const { settings, store } = await getCheckoutSettings();
      const gateways = settings?.enabledGateways || (store as any)?.enabledGateways || {};
      const partialRaw = (gateways as any).partial;
      const partialValue = Number(partialRaw?.value);
      const partialDiscountValue = Number(partialRaw?.discountValue);
      const partialConfig: PartialPaymentConfig | null =
        partialRaw?.enabled && Number.isFinite(partialValue) && partialValue > 0
          ? {
              enabled: true,
              mode: partialRaw.mode === 'amount' ? 'amount' : 'percent',
              value: partialValue,
              discountMode: partialRaw.discountMode === 'amount' ? 'amount' : 'percent',
              discountValue: Number.isFinite(partialDiscountValue) && partialDiscountValue > 0 ? partialDiscountValue : 0,
            }
          : null;
      const lineTotal = verifiedItems.reduce(
        (sum, item) => sum + Number(item.price) * item.quantity,
        0,
      );
      const hasBundles = verifiedItems.some((item) => item.variant?.startsWith('Bundle:'));
      const rawPreDiscount =
        orderData.preGatewayDiscountAmount !== undefined
          ? Math.max(0, Number(orderData.preGatewayDiscountAmount) || 0)
          : Math.max(0, Number(orderData.discountAmount) || 0);
      const nonUpsellPreDiscount =
        orderData.couponCode || hasBundles ? Math.max(0, rawPreDiscount - verifiedUpsellDiscount) : 0;
      const coupon = Math.min(lineTotal, nonUpsellPreDiscount + verifiedUpsellDiscount);
      const shipping = Math.max(0, Number(orderData.shipping) || 0);
      const split = splitPartialPayment(
        partialConfig,
        lineTotal + shipping - coupon,
        settings?.codFee ?? 0,
      );
      if (!split || !partialConfig) {
        return {
          success: false,
          message: 'Partial payment is not available for this order. Choose online payment or cash on delivery.',
        };
      }
      totalAmount = split.total;
      const totalPartialDiscount = coupon + (split.discountAmount || 0);
      recordedDiscountAmount = totalPartialDiscount > 0 ? totalPartialDiscount : undefined;
      partialRecord = {
        prepaidAmount: split.prepaidAmount,
        codDue: split.codDue,
        mode: partialConfig.mode,
        value: partialConfig.value,
        discountMode: partialConfig.discountMode,
        discountValue: partialConfig.discountValue,
        discountAmount: split.discountAmount,
      };
    } else if (orderData.paymentMethod !== 'COD' && verifiedItems.some((item) => item.isUpsell)) {
      const lineTotal = verifiedItems.reduce(
        (sum, item) => sum + Number(item.price) * item.quantity,
        0,
      );
      const shipping = Math.max(0, Number(orderData.shipping) || 0);
      const { settings, store } = await getCheckoutSettings();
      const gateways = settings?.enabledGateways || (store as any)?.enabledGateways || {};
      const onlineGatewayKey = orderData.paymentMethod.toLowerCase();
      const onlinePct = Number((gateways as any)?.[onlineGatewayKey]?.discountPercent ?? 0) || 0;
      const maxOnlineDiscount = Math.round(lineTotal * (onlinePct / 100));
      const hasBundles = verifiedItems.some((item) => item.variant?.startsWith('Bundle:'));
      const passedDiscount = Math.max(0, Number(orderData.discountAmount) || 0);
      if (!orderData.couponCode && !hasBundles) {
        const enforcedDiscount = Math.min(lineTotal, maxOnlineDiscount + verifiedUpsellDiscount);
        const minTotal = Math.max(0, lineTotal + shipping - enforcedDiscount);
        if (totalAmount < minTotal - 1) {
          totalAmount = minTotal;
          recordedDiscountAmount = enforcedDiscount > 0 ? enforcedDiscount : undefined;
        }
      } else {
        const minTotal = Math.max(0, lineTotal + shipping - Math.min(lineTotal, passedDiscount));
        if (totalAmount < minTotal - 1) {
          totalAmount = minTotal;
        }
      }
    }

    const orderItemsCreateData = verifiedItems.map(item => {
      let variantInfo: any = undefined;
      if (item.variantId) {
        variantInfo = { variantId: item.variantId, variant: item.variant, image: item.image };
      } else if (item.variant) {
        variantInfo = { variant: item.variant, image: item.image };
      } else if (item.image) {
        variantInfo = { image: item.image };
      }
      return {
        productId: item.productId,
        name: item.name,
        quantity: item.quantity,
        price: Number(item.price), // Ensure price is a number, not string
        variantInfo,
      };
    });

    let order: any = null;
    if (orderData.existingOrderId) {
      const existing = await prisma.order.findUnique({
        where: { id: orderData.existingOrderId },
        include: { items: true },
      });
      // Only reuse if not already paid
      if (existing && existing.paymentStatus !== 'PAID') {
        await prisma.orderItem.deleteMany({ where: { orderId: existing.id } });
        order = await prisma.order.update({
          where: { id: existing.id },
          data: {
            customerEmail: orderData.email,
            customerName: [orderData.firstName, orderData.lastName].filter(Boolean).join(' ') || 'Customer',
            shippingAddress: {
              firstName: orderData.firstName,
              lastName: orderData.lastName || '',
              street: formatStreet(shippingAddress),
              city: shippingAddress.city,
              state: shippingAddress.state,
              zipCode: shippingAddress.pincode,
              phone: orderData.phone || '',
              ...(partialRecord ? { partialPayment: partialRecord } : {}),
            },
            billingAddress: {
              firstName: orderData.firstName,
              lastName: orderData.lastName || '',
              street: formatStreet(shippingAddress),
              city: shippingAddress.city,
              state: shippingAddress.state,
              zipCode: shippingAddress.pincode,
              phone: orderData.phone || '',
            },
            subtotal: orderData.subtotal ?? orderData.totalAmount,
            tax: orderData.tax ?? 0,
            shipping: orderData.shipping ?? 0,
            total: totalAmount,
            paymentMethod: orderData.paymentMethod,
            paymentStatus: 'PENDING',
            status: 'PENDING',
            couponCode: orderData.couponCode,
            discountAmount: recordedDiscountAmount,
            payuTxnId: orderData.payuTxnId,
            items: {
              create: orderItemsCreateData,
            },
          },
          include: { items: true },
        });
        console.log(`[createOrder] Reusing existing pending order ${order.id} (${order.orderNumber})`);
      }
    }

    if (!order) {
      order = await prisma.order.create({
        data: {
          userId: orderData.userId,
          storeId: storeId,
          orderNumber: orderData.orderNumber || generateOrderNumber(),
          customerEmail: orderData.email,
          customerName: [orderData.firstName, orderData.lastName].filter(Boolean).join(' ') || 'Customer',
          shippingAddress: {
            firstName: orderData.firstName,
            lastName: orderData.lastName || '',
            street: formatStreet(shippingAddress),
            city: shippingAddress.city,
            state: shippingAddress.state,
            zipCode: shippingAddress.pincode,
            phone: orderData.phone || '',
            ...(partialRecord ? { partialPayment: partialRecord } : {}),
          },
          billingAddress: {
            firstName: orderData.firstName,
            lastName: orderData.lastName || '',
            street: formatStreet(shippingAddress),
            city: shippingAddress.city,
            state: shippingAddress.state,
            zipCode: shippingAddress.pincode,
            phone: orderData.phone || '',
          },
          subtotal: orderData.subtotal ?? orderData.totalAmount,
          tax: orderData.tax ?? 0,
          shipping: orderData.shipping ?? 0,
          total: totalAmount,
          paymentMethod: orderData.paymentMethod,
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'UNFULFILLED',
          status: 'PENDING',
          couponCode: orderData.couponCode,
          discountAmount: recordedDiscountAmount,
          source: 'STOREFRONT',
          riskLevel: 'Low',
          payuTxnId: orderData.payuTxnId,
          items: {
            create: orderItemsCreateData,
          },
        },
        include: { items: true },
      });
    }

    // Pre-sync pending online order to Orbit backend so webhooks (Cashfree, Razorpay, PayU)
    // can fulfill it immediately even if mobile UPI backgrounds or kills the browser tab.
    // Skip for COD because createCodOrder already explicitly syncs COD orders.
    if (orderData.paymentMethod !== 'COD') {
      try {
        const apiBase = getApiBase();
        const ordersApiUrl = apiBase.replace('/storefront/public', '/orders');
        await fetch(ordersApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: order.id,
            storeId: storeId,
            orderNumber: order.orderNumber,
            customerName: order.customerName,
            customerEmail: order.customerEmail,
            phone: orderData.phone || '',
            shippingAddress: {
              firstName: orderData.firstName,
              lastName: orderData.lastName || '',
              line1: formatStreet(shippingAddress),
              addressLine1: formatStreet(shippingAddress),
              city: shippingAddress.city,
              state: shippingAddress.state,
              zip: shippingAddress.pincode,
              postalCode: shippingAddress.pincode,
              zipCode: shippingAddress.pincode,
              country: 'IN',
              phone: orderData.phone || '',
              ...(partialRecord ? { partialPayment: partialRecord } : {}),
            },
            billingAddress: {
              firstName: orderData.firstName,
              lastName: orderData.lastName || '',
              line1: formatStreet(shippingAddress),
              addressLine1: formatStreet(shippingAddress),
              city: shippingAddress.city,
              state: shippingAddress.state,
              zip: shippingAddress.pincode,
              postalCode: shippingAddress.pincode,
              zipCode: shippingAddress.pincode,
              country: 'IN',
              phone: orderData.phone || '',
            },
            subtotal: order.subtotal,
            total: order.total,
            shipping: order.shipping,
            tax: order.tax,
            source: 'STOREFRONT',
            paymentStatus: 'PENDING',
            status: 'PENDING',
            paymentMethod: orderData.paymentMethod,
            couponCode: orderData.couponCode,
            discountAmount: recordedDiscountAmount,
            items: verifiedItems.map((item) => ({
              productId: item.productId,
              name: item.name,
              quantity: item.quantity,
              price: Number(item.price),
              variantId: item.variantId,
              variantInfo: item.variantId || item.variant ? {
                id: item.variantId || null,
                variant: item.variant || null,
                image: item.image || null,
              } : undefined,
            })),
          }),
        });
      } catch (syncErr: any) {
        console.warn('[createOrder] Pre-syncing pending order to backend failed (non-blocking):', syncErr.message);
      }
    }

    return { success: true, data: order };
  } catch (error: any) {
    console.error('[createOrder] Error:', error);
    return { success: false, message: error.message };
  }
}

export async function createCodOrder(data: {
  userId: string;
  storeId?: string;
  items: { productId: string; name: string; price: number; quantity: number; image?: string; variantId?: string; variant?: string; isUpsell?: boolean }[];
  totalAmount: number;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  shippingAddress?: {
    flatHouse: string;
    areaStreet: string;
    city: string;
    state: string;
    pincode: string;
  };
  couponCode?: string;
  discountAmount?: number;
}) {
  try {
  const { storeId: resolvedStoreId, settings, store, shippingSettings: rawShippingSettings } = await getCheckoutSettings();
  const storeId = data.storeId || resolvedStoreId;

  if (!storeId) {
    return { success: false, message: 'STORE_ID is required to validate COD stock' };
  }

  const gateways = settings?.enabledGateways || (store as any)?.enabledGateways || {};
  const codEnabled = Boolean((gateways as any).cod?.enabled ?? (gateways as any).cod);
  if (!codEnabled) {
    return { success: false, message: 'Cash on Delivery is not enabled for this store' };
  }

  if (!data.shippingAddress) {
    return { success: false, message: 'Shipping address is required to validate COD stock' };
  }

  // Validate cart has items with valid prices
  if (!data.items || data.items.length === 0) {
    return { success: false, message: 'Cart is empty. Please add items before checkout.' };
  }

  let verifiedUpsellDiscount = 0;
  let verifiedItems = data.items;
  if (data.items.some((item) => item.isUpsell)) {
    const upsellQuote = await validateUpsellItems(
      data.items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        isUpsell: Boolean(item.isUpsell),
        isBundle: Boolean(item.variant?.startsWith('Bundle:') || (item as any).isBundle),
        bundleKey: item.variant?.startsWith('Bundle:') ? item.variant : undefined,
        price: Number(item.price),
      })),
    );
    if (!upsellQuote) {
      return { success: false, message: 'Unable to verify the recommended item offer. Please refresh your cart and try again.' };
    }
    verifiedUpsellDiscount = upsellQuote.discountAmount;
    verifiedItems = data.items.map((item, idx) =>
      item.isUpsell ? { ...item, price: upsellQuote.items[idx].unitPrice } : item,
    );
  }

  const itemSubtotal = verifiedItems.reduce((sum, item) => sum + (Number(item.price) * item.quantity), 0);
  if (itemSubtotal <= 0) {
    return { success: false, message: 'Invalid cart total. Please refresh the page and try again.' };
  }

  // Validate total matches items + COD fee + shipping - discount
  const COD_FEE = settings?.codFee ?? 0;
  const shippingSettings = (rawShippingSettings as any) || {};
  const configuredShippingFee = Number(
    shippingSettings.shippingFee ?? (settings as any)?.shippingFee ?? 0
  );
  const freeShippingThreshold = Number(shippingSettings.freeShippingThreshold ?? 0);
  const shippingEnabled = shippingSettings.enabled !== false;
  const shippingFee =
    !shippingEnabled
      ? 0
      : freeShippingThreshold > 0 && itemSubtotal >= freeShippingThreshold
        ? 0
        : Number.isFinite(configuredShippingFee) && configuredShippingFee > 0
          ? configuredShippingFee
          : 0;
  // For COD orders, discount is ONLY valid from an explicit coupon, bundle discount, or server-verified upsell offer.
  // Online payment discounts must never be applied to COD orders.
  const hasBundleItems = verifiedItems.some((i: any) => i.variant?.startsWith('Bundle:') || (i as any).isBundle);
  const nonUpsellDiscount = data.couponCode || hasBundleItems
    ? Math.max(0, (Number(data.discountAmount) || 0) - verifiedUpsellDiscount)
    : 0;
  const safeDiscount = Math.min(itemSubtotal, nonUpsellDiscount + verifiedUpsellDiscount);
  const calculatedCodTotal = Math.max(0, itemSubtotal + COD_FEE + shippingFee - safeDiscount);
  const finalCodTotal = data.couponCode || hasBundleItems
    ? (Number.isFinite(data.totalAmount) && data.totalAmount >= calculatedCodTotal - 1 ? data.totalAmount : calculatedCodTotal)
    : calculatedCodTotal;

  if (Math.abs(data.totalAmount - finalCodTotal) > 1) {
    console.warn('[COD] Corrected COD total without online discount:', { passed: data.totalAmount, enforced: finalCodTotal, itemSubtotal, shippingFee, safeDiscount });
  }

  const customerName = [data.firstName, data.lastName].filter(Boolean).join(' ') || 'Customer';

  if (data.couponCode) {
    try {
      const apiBase = getApiBase();
      let validateUrl = '';
      if (apiBase.includes('/storefront/public')) {
        validateUrl = apiBase.replace('/storefront/public', '/coupons/validate');
      } else {
        const sanitizedBase = apiBase.replace(/\/+$/, '');
        validateUrl = sanitizedBase.endsWith('/api') ? `${sanitizedBase}/coupons/validate` : `${sanitizedBase}/api/coupons/validate`;
      }
      const vRes = await fetch(validateUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: data.couponCode,
          storeId,
          orderTotal: itemSubtotal,
          paymentMethod: 'COD',
          cartItems: verifiedItems,
        }),
      });
      const vData = await vRes.json();
      if (!vRes.ok || !vData.valid) {
        return {
          success: false,
          message: vData.message || `Coupon "${data.couponCode}" is not eligible for Cash on Delivery.`,
        };
      }
    } catch (err: any) {
      console.warn('[COD] Coupon pre-validation failed:', err.message);
    }
  }

  const localOrderNumber = generateOrderNumber();

  // Try external sync first (for stock validation)
  const externalPayload = {
    storeId,
    orderNumber: localOrderNumber,
    customerName,
    customerEmail: data.email || '',
    shippingAddress: {
      firstName: data.firstName || '',
      lastName: data.lastName || '',
      line1: formatStreet(data.shippingAddress),
      addressLine1: formatStreet(data.shippingAddress),
      city: data.shippingAddress.city,
      state: data.shippingAddress.state,
      zip: data.shippingAddress.pincode,
      postalCode: data.shippingAddress.pincode,
      zipCode: data.shippingAddress.pincode,
      country: 'IN',
      phone: data.phone || '',
    },
    billingAddress: {
      firstName: data.firstName || '',
      lastName: data.lastName || '',
      line1: formatStreet(data.shippingAddress),
      addressLine1: formatStreet(data.shippingAddress),
      city: data.shippingAddress.city,
      state: data.shippingAddress.state,
      zip: data.shippingAddress.pincode,
      postalCode: data.shippingAddress.pincode,
      zipCode: data.shippingAddress.pincode,
      country: 'IN',
      phone: data.phone || '',
    },
    subtotal: itemSubtotal,
    total: finalCodTotal,
    shipping: shippingFee,
    tax: 0,
    source: 'STOREFRONT',
    paymentMethod: 'COD',
    paymentStatus: 'PENDING',
    status: 'PENDING',
    couponCode: data.couponCode || null,
    discountAmount: safeDiscount > 0 ? safeDiscount : null,
    items: verifiedItems.map((item) => ({
      productId: item.productId || item.name,
      name: item.name,
      quantity: item.quantity,
      price: Number(item.price),
      variantId: item.variantId || undefined,
      variantInfo: {
        id: item.variantId || null,
        variant: item.variant || null,
        image: item.image || null,
      },
    })),
  };

  let externalSyncFailed = false;
  let responseBody = '';
  let responseStatus = 500;
  
  if (storeId === 's-1') {
    console.log('[COD] Bypassing external sync for demo store');
  } else {
    try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    const apiBase = getApiBase();
    const ordersApiUrl = apiBase.replace('/storefront/public', '/orders');
    const response = await fetch(ordersApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(externalPayload),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    responseStatus = response.status;
    responseBody = await response.text();

    if (!response.ok) {
      console.warn('[COD] External order sync failed with status:', response.status, 'Response:', responseBody);
      externalSyncFailed = true;
    } else {
      console.log('[COD] External order sync succeeded:', response.status);
    }
    } catch (err: any) {
      console.warn('[COD] External API unreachable, creating local order (fallback):', err.message);
      externalSyncFailed = true;
      responseBody = err.message;
    }
  }

  // External sync MUST succeed - reject if it fails
  if (externalSyncFailed) {
    const errorMsg = responseBody ? getCodFailureMessage(responseBody, responseStatus) : 'Unable to verify stock availability. Please try again.';
    return { success: false, message: errorMsg };
  }

  // External sync succeeded, create local order
  const orderResult = await createOrder({
    userId: data.userId,
    storeId,
    orderNumber: localOrderNumber,
    items: verifiedItems.map(item => ({
      productId: item.productId || item.name,
      name: item.name,
      price: Number(item.price),
      quantity: item.quantity,
      image: item.image,
      variantId: item.variantId,
      variant: item.variant,
      isUpsell: item.isUpsell,
    })),
    totalAmount: finalCodTotal,
    subtotal: itemSubtotal,
    tax: 0,
    shipping: shippingFee,
    paymentMethod: 'COD',
    firstName: data.firstName || '',
    lastName: data.lastName || '',
    email: data.email || '',
    phone: data.phone,
    shippingAddress: data.shippingAddress,
    couponCode: data.couponCode,
    discountAmount: safeDiscount > 0 ? safeDiscount : undefined,
  });

  if (!orderResult.success) {
    return { success: false, message: orderResult.message };
  }

  return {
    success: true,
    orderId: String(orderResult.data?.id),
  };
  } catch (error: any) {
    console.error('[createCodOrder] Error:', error);
    return { success: false, message: error?.message || 'Failed to place Cash on Delivery order' };
  }
}

export async function updateOrderStatus(
  orderId: string,
  status: string,
  payuTxnId?: string
) {
  try {
    // Validate status value to prevent enum injection
    const validStatuses = ['PENDING', 'CONFIRMED', 'CANCELLED', 'REFUNDED', 'SHIPPED', 'DELIVERED'];
    if (!validStatuses.includes(status.toUpperCase())) {
      return { success: false, message: "Invalid order status" };
    }

    const order = await prisma.order.update({
      where: { id: orderId },
      data: {
        status: status.toUpperCase(),
        ...(payuTxnId && { payuTxnId }),
      },
    });
    return { success: true, data: order };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function updateOrderByTxnId(txnId: string, status: string, payuResponse?: any) {
  try {
    const order = await prisma.order.update({
      where: { payuTxnId: txnId },
      data: { payuStatus: status, payuResponse },
    });
    return { success: true, data: order };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function getOrderById(orderId: string, storeId?: string) {
  try {
    let targetStoreId = storeId;
    if (!targetStoreId) {
      targetStoreId = await getServerStoreId();
    }
    if (!targetStoreId) {
      try {
        const ctx = await getStoreContext();
        if (ctx.storeId) targetStoreId = ctx.storeId;
      } catch (err) {
        console.warn('[getOrderById] Error resolving storeId from context:', err);
      }
    }

    const whereClause: any = { id: orderId };
    if (targetStoreId) {
      whereClause.storeId = targetStoreId;
    }

    const order = await prisma.order.findFirst({
      where: whereClause,
      include: { items: true },
    });
    const syncedOrder = order ? await syncPendingOrderWithBackend(order) : order;
    return { success: true, data: syncedOrder };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function linkOrderToUser(orderId: string, userId: string) {
  try {
    await prisma.order.update({
      where: { id: orderId },
      data: { userId },
    });
    return { success: true };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function getOrdersByPhone(phone: string, userId?: string, storeId?: string) {
  try {
    const cleanPhone = phone.replace(/\D/g, '');
    const last10 = cleanPhone.slice(-10);
    const phoneFormats = Array.from(
      new Set([phone, cleanPhone, last10, `+91${last10}`, `91${last10}`])
    );

    // Resolve storeId so we only return orders for the current store
    let targetStoreId = storeId;
    if (!targetStoreId) {
      targetStoreId = await getServerStoreId();
    }
    if (!targetStoreId) {
      try {
        const ctx = await getStoreContext();
        if (ctx.storeId) targetStoreId = ctx.storeId;
      } catch (err) {
        console.warn('[getOrdersByPhone] Error resolving storeId from context:', err);
      }
    }

    // Find user by phone if userId is not given
    let targetUserId = userId;
    if (!targetUserId) {
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { phone: last10 },
            { phone: cleanPhone },
            { phone: phone },
          ],
        },
      });
      if (user) {
        targetUserId = user.id;
      }
    }

    const tempUserIds = phoneFormats.flatMap((p) => [
      `temp_${p}`,
      `user_${p}`,
      p,
    ]);

    // Update any orphaned temp orders to point to targetUserId if found
    if (targetUserId) {
      try {
        const updateWhere: any = {
          userId: { in: tempUserIds },
        };
        if (targetStoreId) {
          updateWhere.storeId = targetStoreId;
        }
        await prisma.order.updateMany({
          where: updateWhere,
          data: {
            userId: targetUserId,
          },
        });
      } catch (linkErr) {
        console.warn('[getOrdersByPhone] Error updating temp orders:', linkErr);
      }
    }

    // Try query with targetUserId, temp userIds, and JSON phone paths
    let orders: any[] = [];
    try {
      const whereOr: any[] = [];
      if (targetUserId) {
        whereOr.push({ userId: targetUserId });
      }
      whereOr.push({ userId: { in: tempUserIds } });

      for (const p of phoneFormats) {
        whereOr.push({
          shippingAddress: {
            path: ['phone'],
            equals: p,
          },
        });
      }

      const mainWhere: any = { OR: whereOr };
      if (targetStoreId) {
        mainWhere.storeId = targetStoreId;
      }

      orders = await prisma.order.findMany({
        where: mainWhere,
        orderBy: { createdAt: 'desc' },
        include: { items: true },
      });
    } catch (queryErr) {
      console.warn('[getOrdersByPhone] JSON path query failed, falling back to userId query:', queryErr);
      const userIdsToFind = [...tempUserIds];
      if (targetUserId) userIdsToFind.push(targetUserId);

      const fallbackWhere: any = { userId: { in: userIdsToFind } };
      if (targetStoreId) {
        fallbackWhere.storeId = targetStoreId;
      }

      orders = await prisma.order.findMany({
        where: fallbackWhere,
        orderBy: { createdAt: 'desc' },
        include: { items: true },
      });
    }

    // If targetUserId exists, link any newly found orders that still have old userId
    if (targetUserId && orders.length > 0) {
      const unlinkedIds = orders
        .filter((o) => o.userId !== targetUserId)
        .map((o) => o.id);

      if (unlinkedIds.length > 0) {
        try {
          await prisma.order.updateMany({
            where: { id: { in: unlinkedIds } },
            data: { userId: targetUserId },
          });
        } catch (e) {
          console.warn('[getOrdersByPhone] Error linking unlinked orders:', e);
        }
      }
    }

    const syncedOrders = await reconcileRecentPendingOrders(orders);
    return { success: true, data: syncedOrders };
  } catch (error: any) {
    console.error('[getOrdersByPhone] Error:', error);
    return { success: false, message: error.message };
  }
}

export async function getOrdersByUser(userId: string, phone?: string, storeId?: string) {
  if (phone) {
    return getOrdersByPhone(phone, userId, storeId);
  }

  try {
    let targetStoreId = storeId;
    if (!targetStoreId) {
      targetStoreId = await getServerStoreId();
    }
    if (!targetStoreId) {
      try {
        const ctx = await getStoreContext();
        if (ctx.storeId) targetStoreId = ctx.storeId;
      } catch (err) {
        console.warn('[getOrdersByUser] Error resolving storeId from context:', err);
      }
    }

    const whereClause: any = { userId };
    if (targetStoreId) {
      whereClause.storeId = targetStoreId;
    }

    const orders = await prisma.order.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    });
    const syncedOrders = await reconcileRecentPendingOrders(orders);
    return { success: true, data: syncedOrders };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

type OnlinePaymentMethod = 'PAYU' | 'RAZORPAY' | 'CASHFREE';

export async function confirmAndSyncOnlineOrder(
  orderId: string,
  paymentMethod: OnlinePaymentMethod,
  transactionId?: string,
  providerStatus?: string,
  providerResponse?: any,
) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      return { success: false, message: 'Order not found' };
    }

    // If order is already paid, just return it
    if (order.paymentStatus === 'PAID') {
      console.log(`[Sync] Order ${orderId} already marked PAID. Skipping backend sync.`);
      return { success: true, data: order };
    }

    console.log(`[Sync] Confirming and syncing Order ${orderId} to backend...`);

    // 1. Update local order status
    const isPartial = order.paymentMethod === 'PARTIAL';
    const partialPayment = isPartial
      ? (order.shippingAddress as any)?.partialPayment
      : undefined;
    const recordedMethod = isPartial ? 'PARTIAL' : paymentMethod;

    const updatedOrder = await prisma.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: 'PAID',
        status: 'CONFIRMED',
        paymentMethod: recordedMethod,
        ...(paymentMethod === 'PAYU' && transactionId && { payuTxnId: transactionId }),
        ...(paymentMethod === 'PAYU' && providerStatus && { payuStatus: providerStatus }),
        ...(paymentMethod === 'PAYU' && providerResponse && { payuResponse: providerResponse as any }),
      },
      include: { items: true },
    });

    const apiBase = getApiBase();
    const ordersApiUrl = apiBase.replace('/storefront/public', '/orders');

    const externalPayload = {
      id: order.id,
      storeId: order.storeId,
      userId: order.userId,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      shippingAddress: {
        firstName: (order.shippingAddress as any).firstName || '',
        lastName: (order.shippingAddress as any).lastName || '',
        line1: (order.shippingAddress as any).street || '',
        addressLine1: (order.shippingAddress as any).street || '',
        city: (order.shippingAddress as any).city || '',
        state: (order.shippingAddress as any).state || '',
        zip: (order.shippingAddress as any).zipCode || '',
        postalCode: (order.shippingAddress as any).zipCode || '',
        zipCode: (order.shippingAddress as any).zipCode || '',
        country: 'IN',
        phone: (order.shippingAddress as any).phone || '',
        ...(partialPayment ? { partialPayment } : {}),
      },
      billingAddress: {
        firstName: (order.billingAddress as any).firstName || '',
        lastName: (order.billingAddress as any).lastName || '',
        line1: (order.billingAddress as any).street || '',
        addressLine1: (order.billingAddress as any).street || '',
        city: (order.billingAddress as any).city || '',
        state: (order.billingAddress as any).state || '',
        zip: (order.billingAddress as any).zipCode || '',
        postalCode: (order.billingAddress as any).zipCode || '',
        zipCode: (order.billingAddress as any).zipCode || '',
        country: 'IN',
        phone: (order.billingAddress as any).phone || '',
      },
      subtotal: order.subtotal,
      total: order.total,
      shipping: order.shipping,
      tax: order.tax,
      couponCode: order.couponCode || null,
      discountAmount: order.discountAmount || null,
      source: 'STOREFRONT',
      paymentStatus: 'PAID',
      paymentMethod: recordedMethod,
      logisticsPaymentMode: isPartial ? 'COD' : undefined,
      partialPayment: partialPayment || undefined,
      status: 'CONFIRMED',
      items: order.items.map((item: any) => ({
        productId: item.productId,
        name: item.name,
        quantity: item.quantity,
        price: Number(item.price),
        variantInfo: item.variantInfo || undefined,
      })),
    };

    const response = await fetch(ordersApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(externalPayload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.warn(`[Sync] Failed to sync order to backend:`, errorText);
    } else {
      console.log(`[Sync] Order ${orderId} successfully synced to backend.`);
    }

    return { success: true, data: updatedOrder };
  } catch (error: any) {
    console.error('[confirmAndSyncOnlineOrder] Error:', error);
    return { success: false, message: error.message };
  }
}

export async function confirmAndSyncPayUOrder(orderId: string, txnId: string, payuStatus?: string, payuResponse?: any) {
  return confirmAndSyncOnlineOrder(orderId, 'PAYU', txnId, payuStatus, payuResponse);
}

export async function cancelPendingOrder(orderId: string) {
  try {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, paymentStatus: true, status: true, storeId: true },
    });
    if (!existing || existing.paymentStatus === 'PAID') {
      return { success: false, message: 'Order cannot be cancelled' };
    }

    // 'VOIDED' is not a valid PaymentStatus in the database enum
    // (PENDING | PAID | FAILED | REFUNDED), so that write always failed and the
    // abandoned attempt stayed "pending". Mark it as a failed, cancelled attempt.
    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: 'CANCELLED',
        paymentStatus: 'FAILED',
      },
    });

    try {
      const apiBase = getApiBase();
      const cancelUrl = `${apiBase.replace('/storefront/public', '/orders')}/${encodeURIComponent(orderId)}/status`;
      await fetch(cancelUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED' }),
      });
    } catch (e: any) {
      console.warn('[cancelPendingOrder] Failed to sync cancellation to backend (non-critical):', e.message);
    }

    return { success: true };
  } catch (error: any) {
    console.warn('[cancelPendingOrder] Error:', error.message);
    return { success: false, message: error.message };
  }
}
