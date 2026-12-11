"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ShoppingBag,
  CheckCircle2,
  Truck,
  ShieldCheck,
  PhoneCall,
  Lock,
  ChevronDown,
  ChevronRight,
  Loader2,
  MapPin,
  RefreshCw,
  Tag,
  X,
  IndianRupee,
  Award,
} from "lucide-react";
import { useCart } from "@/components/CartProvider";
import UpsellRecommendations from "@/components/UpsellRecommendations";
import { useUpsellQuote } from "@/components/useUpsellQuote";
import { sameCartLine } from "@/lib/cart-line-identity";
import { useAnalytics } from "@/components/AnalyticsProvider";
import { sendOtp, sendOtpWhatsApp, verifyOtp, createSession, validateSession } from "@/actions/otp-actions";
import { getUserByPhone, createOrUpdateUser } from "@/actions/user-actions";
import {
  createAddress,
  createOrder,
  createCodOrder,
  cancelPendingOrder,
  getOrderById,
} from "@/actions/order-actions";
import { initializeCartSession, completeCartSession } from "@/actions/cart-actions";
import {
  initiatePayUPayment,
  initiateRazorpayPayment,
  verifyRazorpayPayment,
  initiateCashfreePayment,
  verifyCashfreePayment,
} from "@/actions/payment-actions";
import { validateCouponAction, listPublicCouponsAction } from "@/actions/coupon-actions";
import { getInitialCheckoutState, type EnabledPaymentMethods } from "@/actions/checkout-actions";
import { splitPartialPayment, type PartialPaymentConfig } from "@/lib/partial-payment";
import OtpStep from "@/components/OtpStep";
import DetailsForm from "@/components/DetailsForm";
import AddressSection from "@/components/AddressSection";
import PaymentStep from "@/components/PaymentStep";
import OrderSummary from "@/components/OrderSummary";
import { normalizeMobileInput } from "@/lib/phone";
import "./checkout.css";

const indianStates = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam",
  "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli", "Daman and Diu",
  "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
  "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"
];

const SuccessStep = dynamic(() => import("@/components/SuccessStep"), {
  ssr: false,
});

const IndiaFlag = () => (
  <svg width="20" height="14" viewBox="0 0 900 600" style={{ borderRadius: '2px', display: 'inline-block', verticalAlign: 'middle' }}>
    <rect width="900" height="200" fill="#FF9933" />
    <rect y="200" width="900" height="200" fill="#FFFFFF" />
    <rect y="400" width="900" height="200" fill="#128807" />
    <circle cx="450" cy="300" r="80" fill="none" stroke="#000080" strokeWidth="10" />
  </svg>
);

type Step = "identify" | "verify" | "details" | "payment" | "success";
type OnlineGateway = "PAYU" | "RAZORPAY" | "CASHFREE";
type PaymentAction = "COD" | "PARTIAL" | OnlineGateway;
type PaymentUi = "online" | "cod" | "partial" | null;

const gatewayLabels: Record<OnlineGateway, string> = {
  PAYU: "PayU",
  RAZORPAY: "Razorpay",
  CASHFREE: "Cashfree",
};

// One-line street, whether it was saved as a single field or as house and area
const formatAddressStreet = (address: { flatHouse?: string; areaStreet?: string }) =>
  [address.flatHouse, address.areaStreet].filter(Boolean).join(", ");

export default function CheckoutPage() {
  const { track } = useAnalytics();
  const { cartItems: contextCartItems, clearCart: contextClearCart, cartTotal: contextCartTotal, isHydrated, addToCart, removeFromCart } = useCart();
  const [buyNowItems, setBuyNowItems] = useState<any[] | null>(null);
  const [buyNowChecked, setBuyNowChecked] = useState(false);

  const cartItems = buyNowItems || contextCartItems;
  const { hasUpsell, isLoading: upsellQuoteLoading, quote: upsellQuote } = useUpsellQuote(cartItems);
  const upsellDiscount = upsellQuote?.discountAmount || 0;
  const cartTotal = buyNowItems ? buyNowItems.reduce((acc, item) => acc + item.price * item.quantity, 0) : contextCartTotal;
  
  const clearCart = useCallback(() => {
    if (buyNowItems) {
      sessionStorage.removeItem("buyNowItem");
      setBuyNowItems(null);
    } else {
      contextClearCart();
    }
  }, [buyNowItems, contextClearCart]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("buyNow") === "true") {
      const item = sessionStorage.getItem("buyNowItem");
      if (item) {
        try {
          setBuyNowItems([JSON.parse(item)]);
        } catch (e) {
          console.error("Failed to parse buyNowItem", e);
        }
      }
    }
    setBuyNowChecked(true);
  }, []);

  const [codFee, setCodFee] = useState(0);
  const [orderOtpEnabled, setOrderOtpEnabled] = useState(true);
  const [partialConfig, setPartialConfig] = useState<PartialPaymentConfig | null>(null);
  const [onlineDiscountPercent, setOnlineDiscountPercent] = useState(0);
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<EnabledPaymentMethods | null>(null);
  const [onlineGateway, setOnlineGateway] = useState<OnlineGateway | null>(null);
  const paymentOptionsReady = enabledPaymentMethods !== null;
  const codEnabled = enabledPaymentMethods?.cod === true;
  const onlineEnabled = Boolean(onlineGateway);
  const [shippingConfig, setShippingConfig] = useState({
    shippingFee: 0,
    freeShippingThreshold: 0,
    shippingLabel: "Shipment Fee",
    enabled: true,
  });
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [step, setStep] = useState<Step>("identify");
  const [isAddressOpen, setIsAddressOpen] = useState(false);
  const [addressName, setAddressName] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const addressSheetRef = useRef<HTMLDivElement | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [deviceId, setDeviceId] = useState<string>("");

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", ""]);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [user, setUser] = useState<any>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [isSessionVerified, setIsSessionVerified] = useState(false);
  const [pendingAction, setPendingAction] = useState<PaymentAction | null>(null);
  const [otpChannel, setOtpChannel] = useState<'whatsapp' | 'sms' | null>(null);
  const [otpVerified, setOtpVerified] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add("store-checkout");
    document.body.classList.add("store-checkout");
    return () => {
      document.documentElement.classList.remove("store-checkout");
      document.body.classList.remove("store-checkout");
      document.body.classList.remove("store-checkout-payment");
      document.body.classList.remove("store-checkout-otp");
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("store-checkout-payment", step === "payment");
    document.body.classList.toggle("store-checkout-otp", isOtpModalOpen);
  }, [step, isOtpModalOpen]);

  const [successNotice, setSuccessNotice] = useState(false);

  useEffect(() => {
    if (step !== "success") return;
    setSuccessNotice(true);
    const timer = window.setTimeout(() => setSuccessNotice(false), 5000);
    return () => window.clearTimeout(timer);
  }, [step]);

  const [customerFirstName, setCustomerFirstName] = useState("");
  const [customerLastName, setCustomerLastName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [selectedAddress, setSelectedAddress] = useState<any>(null);
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);

  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState({
    type: "HOME",
    flatHouse: "",
    areaStreet: "",
    city: "",
    state: "",
    pincode: "",
    isDefault: true,
  });
  const [pinStatus, setPinStatus] = useState<"idle" | "loading" | "found" | "failed">("idle");
  const latestPinRef = useRef("");

  const [paymentMethod, setPaymentMethod] = useState<PaymentAction | null>(null);
  const [paymentUi, setPaymentUi] = useState<PaymentUi>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [cartSessionId, setCartSessionId] = useState<string | null>(null);
  const [payUData, setPayUData] = useState<any>(null);
  const launchAttemptedRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const paymentCompletedRef = useRef(false);
  const isRecoveringPendingRef = useRef(false);
  const pendingOnlineOrderRef = useRef<{
    orderId: string;
    orderNumber: string;
  } | null>(null);

  const recoverPaidPendingOrder = useCallback(async (pendingId: string) => {
    if (!pendingId || paymentCompletedRef.current || isRecoveringPendingRef.current || isSubmittingRef.current) {
      return;
    }
    isRecoveringPendingRef.current = true;
    try {
      const res = await getOrderById(pendingId);
      const paidOrder = res?.data as any;
      if (!res?.success || !paidOrder) return;
      if (String(paidOrder.paymentStatus || "").toUpperCase() !== "PAID") return;
      if (paymentCompletedRef.current) return;

      paymentCompletedRef.current = true;
      const partial = paidOrder.paymentMethod === "PARTIAL"
        ? paidOrder.shippingAddress?.partialPayment
        : undefined;
      const capturedItems = cartItems.length > 0
        ? [...cartItems]
        : (paidOrder.items || []).map((it: any) => ({
            id: it.productId || it.id,
            name: it.name,
            quantity: it.quantity,
            price: Number(it.price),
            image: it.variantInfo?.image,
            variant: it.variantInfo?.variant,
            variantId: it.variantInfo?.variantId,
          }));

      setOrderId(paidOrder.id);
      setOrderSummary({
        items: capturedItems,
        subtotal: Number(paidOrder.subtotal ?? paidOrder.total ?? 0),
        paymentMethod: paidOrder.paymentMethod || "ONLINE",
        discountAmount: Number(paidOrder.discountAmount || 0),
        couponCode: paidOrder.couponCode || null,
        shippingFee: paidOrder.shipping ? Number(paidOrder.shipping) : 0,
        shippingLabel: shippingConfig.shippingLabel,
        total: Number(paidOrder.total ?? 0),
        prepaidAmount: partial?.prepaidAmount,
        codDue: partial?.codDue,
      });
      pendingOnlineOrderRef.current = null;
      try {
        sessionStorage.removeItem("active_pending_online_order");
      } catch {}
      clearCart();

      const activeCartId = cartSessionId || (typeof window !== "undefined"
        ? sessionStorage.getItem("active_cart_id")
        : null);
      if (activeCartId) {
        completeCartSession(activeCartId).catch(console.error);
        sessionStorage.removeItem("active_cart_id");
      }

      try {
        track("Purchase", {
          content_ids: capturedItems.map((item: any) => item.id),
          value: Number(paidOrder.total ?? 0),
          currency: "INR",
          transaction_id: paidOrder.id,
          payment_method: paidOrder.paymentMethod || "ONLINE",
        });
      } catch (analyticsError) {
        console.warn("[Analytics] Failed to track recovered Purchase:", analyticsError);
      }

      setError(null);
      setIsLoading(false);
      setStep("success");
    } catch (err) {
      console.warn("[Checkout] Pending order recovery check failed:", err);
    } finally {
      isRecoveringPendingRef.current = false;
    }
  }, [cartItems, cartSessionId, clearCart, shippingConfig.shippingLabel, track]);

  const hasCheckedMountRecoveryRef = useRef(false);

  useEffect(() => {
    if (hasCheckedMountRecoveryRef.current) return;
    hasCheckedMountRecoveryRef.current = true;
    try {
      const stored = sessionStorage.getItem("active_pending_online_order");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.orderId && parsed?.orderNumber) {
          pendingOnlineOrderRef.current = parsed;
          setPendingOrderId(parsed.orderId);
          recoverPaidPendingOrder(parsed.orderId);
        }
      }
    } catch {}
  }, [recoverPaidPendingOrder]);

  useEffect(() => {
    if (step === "success") return;
    let returnTimer: number | null = null;

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const pendingId = pendingOnlineOrderRef.current?.orderId;
      if (!pendingId || paymentCompletedRef.current) return;
      if (returnTimer) window.clearTimeout(returnTimer);
      // Allow gateway modal callbacks (Razorpay/Cashfree) first chance to complete normally
      returnTimer = window.setTimeout(() => {
        if (!paymentCompletedRef.current && !isSubmittingRef.current && pendingOnlineOrderRef.current?.orderId) {
          recoverPaidPendingOrder(pendingOnlineOrderRef.current.orderId);
        }
      }, 1500);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (returnTimer) window.clearTimeout(returnTimer);
    };
  }, [step, recoverPaidPendingOrder]);

  const [orderSummary, setOrderSummary] = useState<{
    items: typeof cartItems;
    subtotal: number;
    paymentMethod: string | null;
    discountAmount?: number;
    couponCode?: string | null;
    shippingFee?: number;
    shippingLabel?: string;
    total?: number;
    prepaidAmount?: number;
    codDue?: number;
  } | null>(null);

  // Coupon state variables
  const [couponInput, setCouponInput] = useState("");
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [appliedGiftItem, setAppliedGiftItem] = useState<any | null>(null);
  const appliedCouponRef = useRef<any>(null);
  appliedCouponRef.current = appliedCoupon;
  const appliedGiftItemRef = useRef<any>(null);
  appliedGiftItemRef.current = appliedGiftItem;
  const [giftPickerData, setGiftPickerData] = useState<{
    isOpen: boolean;
    products: any[];
    coupon: any;
    getsDiscountType: string;
    getsDiscountValue: number;
    getsQty: number;
  } | null>(null);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [availableOffers, setAvailableOffers] = useState<any[]>([]);
  const [offersOpen, setOffersOpen] = useState(false);

  const subtotal = useMemo(
    () => cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0),
    [cartItems],
  );

  const bundleDiscountTotal = useMemo(
    () =>
      cartItems.reduce(
        (acc, item) =>
          acc +
          (item.type === "BUNDLE" ? item.discountAmount || 0 : 0) *
          item.quantity,
        0,
      ),
    [cartItems],
  );

  const displaySubtotal = useMemo(
    () =>
      cartItems.reduce(
        (acc, item) =>
          acc +
          (item.type === "BUNDLE"
            ? item.regularTotal || item.price
            : item.price) *
          item.quantity,
        0,
      ),
    [cartItems],
  );
  const isFreeShippingCoupon = Boolean(
    appliedCoupon?.type === "FREE_SHIPPING" || appliedCoupon?.freeShipping
  );

  const effectiveShippingFee = useMemo(() => {
    if (isFreeShippingCoupon) return 0;
    if (!shippingConfig.enabled) return 0;
    if (
      shippingConfig.freeShippingThreshold > 0 &&
      subtotal >= shippingConfig.freeShippingThreshold
    )
      return 0;
    return shippingConfig.shippingFee;
  }, [shippingConfig, subtotal, isFreeShippingCoupon]);

  // Shared helper: maps cartItems → order items array + totals
  const buildOrderItems = useCallback(() => {
    const orderItems: any[] = [];
    let totalBundleDiscount = 0;
    let totalRegularSubtotal = 0;

    cartItems.forEach((item) => {
      if (item.type === "BUNDLE" && item.items) {
        const regularTotal =
          item.regularTotal || item.items.reduce((sum: number, i: any) => sum + (i.price || 0), 0);
        const discountAmt = item.discountAmount || 0;
        totalBundleDiscount += discountAmt * item.quantity;
        totalRegularSubtotal += regularTotal * item.quantity;

        item.items.forEach((p: any) => {
          orderItems.push({
            productId: p.id,
            name: p.name,
            price: Number(p.price),
            quantity: item.quantity,
            image: p.image || "",
            variantId: undefined,
            variant: `Bundle: ${item.name}`,
          });
        });
      } else {
        totalRegularSubtotal += item.price * item.quantity;
        orderItems.push({
          productId: item.id,
          name: item.name,
          price: Number(item.price),
          quantity: item.quantity,
          image: item.images?.[0] || "",
          variantId: item.variantId,
          isUpsell: item.isUpsell === true,
          variant: item.variants
            ? Object.entries(item.variants)
              .map(([k, v]) => `${k}: ${v}`)
              .join(", ")
            : undefined,
        });
      }
    });

    return { orderItems, totalBundleDiscount, totalRegularSubtotal };
  }, [cartItems]);

  const partialSplit = useMemo(() => {
    if (!partialConfig) return null;
    const { orderItems } = buildOrderItems();
    const lineTotal = orderItems.reduce(
      (sum, item) => sum + Number(item.price) * item.quantity,
      0,
    );
    const coupon = Math.min(lineTotal, Math.max(0, discountAmount + upsellDiscount));
    return splitPartialPayment(
      partialConfig,
      lineTotal + effectiveShippingFee - coupon,
      codFee,
    );
  }, [partialConfig, buildOrderItems, discountAmount, upsellDiscount, effectiveShippingFee, codFee]);
  const partialAvailable = Boolean(partialSplit && onlineEnabled);

  const partialDiscountAmount = (paymentUi === "partial" || paymentMethod === "PARTIAL") && partialSplit
    ? (partialSplit.discountAmount || 0)
    : 0;
  const onlineDiscountAmount = (paymentUi === 'online' || (paymentMethod && paymentMethod !== 'COD' && paymentMethod !== 'PARTIAL' && paymentUi !== 'partial' && paymentUi !== 'cod'))
    ? Math.round(displaySubtotal * (onlineDiscountPercent / 100))
    : 0;
  
  const displayDiscountTotal = discountAmount + bundleDiscountTotal + onlineDiscountAmount + partialDiscountAmount + (upsellQuote?.discountAmount || 0);

  const handleApplyCouponResult = useCallback((result: any) => {
    if (!result.success) {
      setCouponError(result.message || "Invalid coupon code");
      return;
    }

    // Case A: Merchant configured 1 specific Y product -> automatically add it!
    if (result.requiresAction === 'AUTO_ADD' && result.autoAddProduct) {
      const prod = result.autoAddProduct;
      const giftItem = {
        id: prod.id,
        name: prod.name,
        price: Number(prod.price || 0),
        quantity: 1,
        images: prod.images || (prod.image ? [prod.image] : []),
        image: prod.image,
        variantId: prod.variantId || undefined,
        isFreeGift: true,
      };
      setAppliedGiftItem(giftItem);
      if (buyNowItems) {
        setBuyNowItems((prev) => (prev ? [...prev.filter((i) => i.id !== giftItem.id), giftItem] : [giftItem]));
      } else {
        addToCart(giftItem, 1);
      }
      const couponWithMeta = {
        ...result.coupon,
        freeShipping: result.freeShipping,
        applicablePaymentMethods: result.applicablePaymentMethods || result.coupon?.applicablePaymentMethods || 'both',
      };
      setAppliedCoupon(couponWithMeta);
      setDiscountAmount(result.discountAmount || result.discount || 0);
      setOffersOpen(false);
      setCouponError(null);
      return;
    }

    // Case B: Merchant gave multiple specific products or any product -> prompt customer to choose!
    if (result.requiresAction === 'SELECT_ITEM' && result.availableGiftProducts) {
      const couponWithMeta = {
        ...result.coupon,
        freeShipping: result.freeShipping,
        applicablePaymentMethods: result.applicablePaymentMethods || result.coupon?.applicablePaymentMethods || 'both',
      };
      setGiftPickerData({
        isOpen: true,
        products: result.availableGiftProducts,
        coupon: couponWithMeta,
        getsDiscountType: result.getsDiscountType,
        getsDiscountValue: result.getsDiscountValue,
        getsQty: result.getsQty || 1,
      });
      setOffersOpen(false);
      setCouponError(null);
      return;
    }

    // Case C: Standard coupon or customer already has the qualifying items
    if (result.coupon) {
      const couponWithMeta = {
        ...result.coupon,
        freeShipping: result.freeShipping,
        applicablePaymentMethods: result.applicablePaymentMethods || result.coupon?.applicablePaymentMethods || 'both',
      };
      setAppliedCoupon(couponWithMeta);
      setDiscountAmount(result.discountAmount || result.discount || 0);
      setOffersOpen(false);
      setCouponError(null);
    }
  }, [buyNowItems, addToCart]);

  const handleSelectGiftProduct = useCallback((product: any) => {
    if (product.inStock === false || (product.stock !== undefined && Number(product.stock) <= 0)) {
      setCouponError(`"${product.name}" is currently out of stock. Please choose another item.`);
      return;
    }

    const giftItem = {
      id: product.id,
      name: product.name,
      price: Number(product.price || 0),
      quantity: 1,
      images: product.images || (product.image ? [product.image] : []),
      image: product.image,
      variantId: product.variantId || product.variants?.[0]?.id || undefined,
      isFreeGift: true,
    };
    setAppliedGiftItem(giftItem);
    if (buyNowItems) {
      setBuyNowItems((prev) => (prev ? [...prev.filter((i) => i.id !== giftItem.id), giftItem] : [giftItem]));
    } else {
      addToCart(giftItem, 1);
    }

    let calculatedDiscount = 0;
    const discType = giftPickerData?.getsDiscountType || 'free';
    const discValue = Number(giftPickerData?.getsDiscountValue || 0);
    if (discType === 'free') {
      calculatedDiscount = giftItem.price;
    } else if (discType === 'percentage') {
      calculatedDiscount = giftItem.price * (discValue / 100);
    } else if (discType === 'amount_off') {
      calculatedDiscount = Math.min(giftItem.price, discValue);
    }

    setAppliedCoupon(giftPickerData?.coupon || null);
    setDiscountAmount(calculatedDiscount);
    setGiftPickerData(null);
  }, [buyNowItems, addToCart, giftPickerData]);

  const handleApplyCoupon = useCallback(async () => {
    if (!couponInput.trim()) return;
    setIsApplyingCoupon(true);
    setCouponError(null);
    try {
      const pm = paymentUi === 'cod' || paymentMethod === 'COD' ? 'COD' : (paymentUi === 'online' ? 'ONLINE' : (paymentUi === 'partial' || paymentMethod === 'PARTIAL' ? 'PARTIAL' : undefined));
      const result = await validateCouponAction(couponInput, subtotal, cartItems, pm);
      handleApplyCouponResult(result);
    } catch (err: any) {
      setCouponError("Failed to validate coupon code. Please try again.");
    } finally {
      setIsApplyingCoupon(false);
    }
  }, [couponInput, subtotal, cartItems, paymentUi, paymentMethod, handleApplyCouponResult]);

  const handleRemoveCoupon = useCallback(() => {
    const gift = appliedGiftItemRef.current || appliedGiftItem;
    if (gift) {
      if (buyNowItems) {
        setBuyNowItems((prev) => (prev ? prev.filter((i) => i.id !== gift.id && !i.isFreeGift) : null));
      } else {
        removeFromCart(gift.id);
      }
      setAppliedGiftItem(null);
    }
    if (buyNowItems) {
      setBuyNowItems((prev) => (prev ? prev.filter((i) => !i.isFreeGift && (!gift || i.id !== gift.id)) : null));
    }
    cartItems.forEach((item: any) => {
      if (item.isFreeGift || (gift && item.id === gift.id)) {
        removeFromCart(item.id);
      }
    });
    setAppliedCoupon(null);
    setDiscountAmount(0);
    setCouponInput("");
    setCouponError(null);
  }, [appliedGiftItem, buyNowItems, removeFromCart, cartItems]);

  useEffect(() => {
    if (step !== "payment") return;
    let cancelled = false;
    listPublicCouponsAction()
      .then((result) => {
        if (!cancelled) setAvailableOffers(result.coupons || []);
      })
      .catch(() => {
        if (!cancelled) setAvailableOffers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [step]);

  const applyOfferCode = useCallback(async (code: string) => {
    if (!code.trim()) return;
    setCouponInput(code.toUpperCase());
    setIsApplyingCoupon(true);
    setCouponError(null);
    try {
      const pm = paymentUi === 'cod' || paymentMethod === 'COD' ? 'COD' : (paymentUi === 'online' ? 'ONLINE' : (paymentUi === 'partial' || paymentMethod === 'PARTIAL' ? 'PARTIAL' : undefined));
      const result = await validateCouponAction(code, subtotal, cartItems, pm);
      handleApplyCouponResult(result);
    } catch {
      setCouponError("Failed to validate coupon code. Please try again.");
    } finally {
      setIsApplyingCoupon(false);
    }
  }, [subtotal, cartItems, paymentUi, paymentMethod, handleApplyCouponResult]);

  // Redirect to PayU Hosted Checkout (to avoid domain whitelisting issues)
  useEffect(() => {
    if (!payUData || !pendingOrderId) return;
    if (launchAttemptedRef.current) return;
    launchAttemptedRef.current = true;

    console.log("Redirecting to PayU Hosted Checkout...", payUData);

    const form = document.createElement("form");
    form.method = "POST";

    // Use isSandbox flag from backend (based on PayU key) — reliable for all environments
    const isSandbox = payUData.isSandbox === true;
    form.action = isSandbox
      ? "https://test.payu.in/_payment"
      : "https://secure.payu.in/_payment";

    // Remove isSandbox from the fields we POST to PayU (PayU doesn't accept it)
    const { isSandbox: _ignored, ...payUFields } = payUData;

    // Append fields (excluding isSandbox which is internal-only)
    Object.entries(payUFields).forEach(([key, val]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = key;
      input.value = String(val);
      form.appendChild(input);
    });

    document.body.appendChild(form);
    form.submit();

    // Clean up state
    setPayUData(null);
    launchAttemptedRef.current = false;
  }, [payUData, pendingOrderId]);

  // Initialize device ID, fetch initial checkout data, and set step in single pass
  const sessionChecked = useRef(false);

  useEffect(() => {
    if (sessionChecked.current) return;
    sessionChecked.current = true;

    // Get or create device ID
    let storedDeviceId = localStorage.getItem("checkout_device_id");
    if (!storedDeviceId) {
      storedDeviceId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem("checkout_device_id", storedDeviceId);
    }
    setDeviceId(storedDeviceId);

    // Validate existing session and fetch storefront settings
    const checkSession = async () => {
      try {
        const initialState = await getInitialCheckoutState();
        
        if (initialState.shippingConfig) {
          setShippingConfig(initialState.shippingConfig);
        }
        if (initialState.codFee !== undefined) {
          setCodFee(initialState.codFee);
        }
        if ((initialState as any).onlineDiscountPercent !== undefined) {
          setOnlineDiscountPercent((initialState as any).onlineDiscountPercent);
        }
        if (initialState.enabledPaymentMethods) {
          setEnabledPaymentMethods(initialState.enabledPaymentMethods);
        } else {
          setEnabledPaymentMethods({ cod: false, payu: false, cashfree: false, razorpay: false });
        }
        if (initialState.orderOtpEnabled !== undefined) {
          setOrderOtpEnabled(initialState.orderOtpEnabled);
        }
        setOnlineGateway(initialState.onlineGateway);
        setPartialConfig(initialState.partialPayment);
        if (initialState.sessionValid && initialState.phone) {
          setPhone(initialState.phone);
          if (initialState.user) {
            setUser(initialState.user);
            setUserId(initialState.user.id);
            setSavedAddresses(initialState.savedAddresses || []);
            if (initialState.customerFirstName) setCustomerFirstName(initialState.customerFirstName);
            if (initialState.customerLastName) setCustomerLastName(initialState.customerLastName);
            if (initialState.customerEmail) setCustomerEmail(initialState.customerEmail);
            
            if (initialState.savedAddresses && initialState.savedAddresses.length > 0) {
              const defaultAddr = initialState.savedAddresses.find((a: any) => a.isDefault) || initialState.savedAddresses[0];
              setSelectedAddress(defaultAddr);
            }
          }
          const isBuyNow = new URLSearchParams(window.location.search).get("buyNow") === "true";
          // Missing details are collected in the address popup on the payment page
          const nextStep = initialState.initialStep === "details" ? "payment" : initialState.initialStep;
          setStep(isBuyNow ? "identify" : nextStep);
        } else {
          setStep("identify");
        }
      } catch (err) {
        console.error("Failed to load checkout state:", err);
        setEnabledPaymentMethods({ cod: false, payu: false, cashfree: false, razorpay: false });
        setOnlineGateway(null);
        setPartialConfig(null);
        setStep("identify");
      }
    };
    checkSession();

    // Track InitiateCheckout event
    try {
      track("InitiateCheckout", {
        content_ids: cartItems.map((item) => item.id),
        num_items: cartItems.reduce((acc, item) => acc + item.quantity, 0),
        value: cartTotal,
        currency: "INR",
      });
    } catch (e) {
      console.warn("[Analytics] Failed to track InitiateCheckout:", e);
    }
  }, []);

  // Auto-apply coupon from URL query param — fires once on mount only
  const autoAppliedRef = useRef(false);
  const subtotalRef = useRef(subtotal);
  subtotalRef.current = subtotal;
  const cartItemsRef = useRef(cartItems);
  cartItemsRef.current = cartItems;
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (autoAppliedRef.current || subtotalRef.current === 0) return;
    const params = new URLSearchParams(window.location.search);
    const urlCoupon = params.get("coupon");
    if (urlCoupon) {
      autoAppliedRef.current = true;
      setCouponInput(urlCoupon);
      setIsApplyingCoupon(true);
      setCouponError(null);
      validateCouponAction(urlCoupon, subtotalRef.current, cartItemsRef.current)
        .then((result) => {
          if (result.success && result.coupon) {
            setAppliedCoupon({
              ...result.coupon,
              freeShipping: result.freeShipping,
              applicablePaymentMethods: result.applicablePaymentMethods || result.coupon?.applicablePaymentMethods || 'both',
            });
            setDiscountAmount(result.discount || 0);
          } else {
            setCouponError(result.message || "Invalid coupon code");
          }
        })
        .catch(() => {
          setCouponError("Failed to validate coupon code. Please try again.");
        })
        .finally(() => {
          setIsApplyingCoupon(false);
        });
    }
  }, []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const interval = setInterval(() => {
      setResendTimer((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resendTimer > 0]);

  const handleOtpChange = useCallback(
    (index: number, value: string) => {
      const digit = value.replace(/\D/g, "").slice(-1);
      const newOtp = [...otp];
      newOtp[index] = digit;
      setOtp(newOtp);

      // Auto-focus next input
      if (digit && index < 3) {
        otpRefs.current[index + 1]?.focus();
      }
    },
    [otp],
  );

  const handleOtpKeyDown = useCallback(
    (index: number, e: React.KeyboardEvent) => {
      if (e.key === "Backspace" && !otp[index] && index > 0) {
        otpRefs.current[index - 1]?.focus();
      }
    },
    [otp],
  );

  const handleSendOtp = async () => {
    if (!phone || phone.length < 10) {
      setError("Please enter a valid phone number");
      return;
    }
    setIsLoading(true);
    setError(null);
    setOtp(['', '', '', '']);
    try {
      const result = await sendOtp({ phone });
      if (result.success) {
        setSessionId((result as any).sessionId || null);
        setOtpChannel('sms');
        setResendTimer(120);
        setStep((current) => (current === 'identify' ? 'verify' : current));
        setTimeout(() => otpRefs.current[0]?.focus(), 100);
      } else {
        throw new Error(result.message);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendWhatsAppOtp = async () => {
    if (!phone || phone.length < 10) {
      setError("Please enter a valid phone number");
      return;
    }
    setIsLoading(true);
    setError(null);
    setOtp(['', '', '', '']);
    setOtpChannel('whatsapp');
    try {
      const result = await sendOtpWhatsApp({ phone });
      if (result.success) {
        setSessionId((result as any).sessionId || null);
        setResendTimer(120);
        setTimeout(() => otpRefs.current[0]?.focus(), 100);
      } else {
        setOtpChannel('sms');
        throw new Error(result.message);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleIdentifySubmit = async () => {
    if (!phone || phone.length < 10) {
      setError("Please enter a valid 10-digit mobile number");
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      // The delivery address is confirmed again for the number just entered
      setSelectedAddress(null);
      setAddressName('');

      const userResult = await getUserByPhone(phone);
      let customerName = 'Customer';
      if (userResult.success && userResult.data) {
        setUser(userResult.data);
        setUserId(userResult.data.id);
        const addresses = userResult.data.addresses || [];
        setSavedAddresses(addresses);
        if (userResult.data.firstName) setCustomerFirstName(userResult.data.firstName);
        if (userResult.data.lastName) setCustomerLastName(userResult.data.lastName);
        if (userResult.data.email) setCustomerEmail(userResult.data.email);
        customerName = [userResult.data.firstName, userResult.data.lastName].filter(Boolean).join(' ') || 'Customer';
      }

      // Initialize abandoned cart session in the background
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);
      const detectedSubdomain = typeof window !== 'undefined'
        ? window.location.hostname.split('.')[0].replace(/^www$/i, '')
        : undefined;

      initializeCartSession({
        phoneNumber: cleanPhone,
        customerName,
        subdomain: detectedSubdomain,
        items: (cartItems || []).map((item) => ({
          productId: item.productId || item.id,
          variantId: item.variantId,
          name: item.name || 'Item',
          price: Number(item.price || 0),
          quantity: Number(item.quantity || 1),
          image: item.image,
        })),
        cartValue: subtotal,
        totalAmount: subtotal + effectiveShippingFee - displayDiscountTotal,
      })
        .then((res: any) => {
          if (res?.success && res?.cartId) {
            setCartSessionId(res.cartId);
            if (typeof window !== 'undefined') {
              sessionStorage.setItem('active_cart_id', res.cartId);
            }
          } else {
            console.warn('[Checkout] Cart tracking init response:', res);
          }
        })
        .catch((e: any) => console.warn('[Checkout] Cart tracking init error:', e));

      setStep('payment');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const otpCode = otp.join('');
    if (!otpCode || otpCode.length !== 4) {
      setError('Please enter the 4-digit code');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const result = await verifyOtp({ phone, code: otpCode, sessionId: sessionId || undefined });
      if (result.success) {
        await createSession(phone, deviceId);

        // Get or create user
        const userResult = await getUserByPhone(phone);
        if (userResult.success && userResult.data) {
          setUser(userResult.data);
          setUserId(userResult.data.id);
          const addresses = userResult.data.addresses || [];
          setSavedAddresses(addresses);
          if (userResult.data.firstName) setCustomerFirstName(userResult.data.firstName);
          if (userResult.data.lastName) setCustomerLastName(userResult.data.lastName);
          if (userResult.data.email) setCustomerEmail(userResult.data.email);
          if (addresses.length > 0) {
            const defaultAddr = addresses.find((a: any) => a.isDefault) || addresses[0];
            setSelectedAddress(defaultAddr);
          }
        } else {
          const newUserResult = await createOrUpdateUser({ phone });
          if (newUserResult.success && newUserResult.data) {
            setUser(newUserResult.data);
            setUserId(newUserResult.data.id);
          }
        }
        setStep('payment');
      } else {
        throw new Error(result.message);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveAddress = async () => {
    if (!addressForm.flatHouse || !addressForm.areaStreet || !addressForm.city || !addressForm.state || !addressForm.pincode) {
      setError('Please fill all address fields');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      // De-duplicate: check if similar address already exists
      const isDuplicate = savedAddresses.some(addr =>
        addr.flatHouse?.toLowerCase().trim() === addressForm.flatHouse.toLowerCase().trim() &&
        addr.areaStreet?.toLowerCase().trim() === addressForm.areaStreet.toLowerCase().trim() &&
        addr.city?.toLowerCase().trim() === addressForm.city.toLowerCase().trim() &&
        addr.state?.toLowerCase().trim() === addressForm.state.toLowerCase().trim() &&
        addr.pincode?.trim() === addressForm.pincode.trim()
      );

      if (isDuplicate) {
        const existingAddr = savedAddresses.find(addr =>
          addr.flatHouse?.toLowerCase().trim() === addressForm.flatHouse.toLowerCase().trim() &&
          addr.areaStreet?.toLowerCase().trim() === addressForm.areaStreet.toLowerCase().trim() &&
          addr.city?.toLowerCase().trim() === addressForm.city.toLowerCase().trim() &&
          addr.state?.toLowerCase().trim() === addressForm.state.toLowerCase().trim() &&
          addr.pincode?.trim() === addressForm.pincode.trim()
        );
        setSelectedAddress(existingAddr);
        setShowAddressForm(false);
        setError(null);
        setIsLoading(false);
        return;
      }

      // Ensure user exists first
      let uid = userId;
      if (!uid) {
        const userResult = await createOrUpdateUser({ phone });
        if (userResult.success && userResult.data) {
          uid = userResult.data.id;
          setUserId(uid);
          setUser(userResult.data);
        }
      }

      if (!uid) {
        throw new Error('Failed to create user');
      }

      const result = await createAddress(uid, addressForm);
      if (result.success && result.data) {
        setSelectedAddress(result.data);
        setSavedAddresses(prev => [result.data, ...prev]);
        setShowAddressForm(false);
        setAddressForm({ type: 'HOME', flatHouse: '', areaStreet: '', city: '', state: '', pincode: '', isDefault: true });
      } else {
        throw new Error(result.message || 'Invalid OTP code');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePincodeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    if (pin === addressForm.pincode) return;

    latestPinRef.current = pin;
    // A different pincode makes the previous city and state stale
    setAddressForm(prev => ({ ...prev, pincode: pin, city: '', state: '' }));

    if (pin.length !== 6) {
      setPinStatus('idle');
      return;
    }

    setPinStatus('loading');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, { signal: controller.signal });
      const data = await res.json();
      // Ignore responses for a pincode the customer has already changed
      if (latestPinRef.current !== pin) return;

      const postOffice = data?.[0]?.Status === 'Success' ? data[0].PostOffice?.[0] : null;
      const city = postOffice?.District || postOffice?.Region || '';
      const state = postOffice?.State || '';
      if (city && state) {
        setAddressForm(prev => ({ ...prev, city, state }));
        setPinStatus('found');
      } else {
        setPinStatus('failed');
      }
    } catch (err) {
      if (latestPinRef.current !== pin) return;
      console.error('Failed to fetch pincode details', err);
      setPinStatus('failed');
    } finally {
      clearTimeout(timeout);
    }
  };

  const hasDeliveryAddress = Boolean(selectedAddress && customerFirstName.trim());

  const openAddressSheet = () => {
    const fullName = `${customerFirstName} ${customerLastName}`.trim();
    if (selectedAddress) {
      const pincode = selectedAddress.pincode || "";
      const city = selectedAddress.city || "";
      const state = selectedAddress.state || "";
      latestPinRef.current = pincode;
      setAddressForm({
        type: selectedAddress.type || "HOME",
        flatHouse: formatAddressStreet(selectedAddress),
        areaStreet: "",
        city,
        state,
        pincode,
        isDefault: selectedAddress.isDefault ?? true,
      });
      setPinStatus(city && state ? "found" : "failed");
      setAddressName(fullName);
    } else {
      // Keep anything already typed if the popup was closed and reopened
      setAddressName((typed) => typed || fullName);
    }
    setAddressError(null);
    setIsAddressOpen(true);
  };

  const closeAddressSheet = () => {
    if (!isLoading) setIsAddressOpen(false);
  };

  // Ask for the address as soon as the payment page opens without one
  useEffect(() => {
    if (step !== "payment") {
      setIsAddressOpen(false);
    } else if (!hasDeliveryAddress) {
      openAddressSheet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Lock page scroll while the popup is open and manage keyboard focus
  useEffect(() => {
    if (!isAddressOpen) return;
    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const pinInput = addressSheetRef.current?.querySelector<HTMLInputElement>("#checkout-pincode");
    const target = pinInput && !pinInput.value ? pinInput : addressSheetRef.current;
    target?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      trigger?.focus?.({ preventScroll: true });
    };
  }, [isAddressOpen]);

  const handleAddressSheetKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      closeAddressSheet();
      return;
    }
    if (e.key !== "Tab") return;
    // Keep Tab focus inside the popup
    const focusable = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input, textarea"),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === addressSheetRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const handleSaveDeliveryAddress = useCallback(async () => {
    setAddressError(null);
    setFieldErrors({});

    const fullName = addressName.trim().replace(/\s+/g, ' ');
    if (!fullName) {
      setAddressError('Full name is required');
      return;
    }
    if (pinStatus === 'loading') {
      setAddressError('Still finding your city and state. Please try again in a moment.');
      return;
    }
    if (addressForm.pincode.length !== 6 || !addressForm.flatHouse.trim() || !addressForm.city.trim() || !addressForm.state.trim()) {
      setAddressError('Please fill all delivery address fields');
      return;
    }

    setIsLoading(true);
    try {
      const parts = fullName.split(' ');
      const fName = parts[0];
      const lName = parts.slice(1).join(' ');

      // De-duplicate: check if similar address already exists
      const existingAddr = savedAddresses.find(addr =>
        formatAddressStreet(addr).toLowerCase().trim() === addressForm.flatHouse.toLowerCase().trim() &&
        addr.city?.toLowerCase().trim() === addressForm.city.toLowerCase().trim() &&
        addr.state?.toLowerCase().trim() === addressForm.state.toLowerCase().trim() &&
        addr.pincode?.trim() === addressForm.pincode.trim()
      );

      // Ensure user exists with details
      let uid = userId;
      if (!uid) {
        const userResult = await createOrUpdateUser({
          phone,
          email: customerEmail || `${phone}@evoc.local`,
          firstName: fName,
          lastName: lName,
        });
        if (userResult.success && userResult.data) {
          uid = userResult.data.id;
          setUserId(uid);
          setUser(userResult.data);
        }
      } else {
        const result = await createOrUpdateUser({
          phone,
          email: customerEmail || `${phone}@evoc.local`,
          firstName: fName,
          lastName: lName,
        });
        if (result.success && result.data) {
          setUser(result.data);
        }
      }

      if (!uid) {
        throw new Error('Failed to create user');
      }

      if (existingAddr) {
        setSelectedAddress(existingAddr);
      } else {
        const result = await createAddress(uid, addressForm);
        if (result.success && result.data) {
          setSelectedAddress(result.data);
          setSavedAddresses(prev => [result.data, ...prev]);
        } else {
          throw new Error(result.message);
        }
      }

      setCustomerFirstName(fName);
      setCustomerLastName(lName);
      setError(null);
      setIsAddressOpen(false);
    } catch (err: any) {
      setAddressError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [
    addressName,
    addressForm,
    pinStatus,
    savedAddresses,
    userId,
    phone,
    customerEmail,
  ]);

  useEffect(() => {
    if (step !== "payment" || !paymentOptionsReady || paymentUi) return;
    if (onlineEnabled && onlineGateway) {
      setPaymentUi("online");
      setPaymentMethod(onlineGateway);
      return;
    }
    if (partialAvailable && onlineGateway) {
      setPaymentUi("partial");
      setPaymentMethod("PARTIAL");
      return;
    }
    if (codEnabled) {
      setPaymentUi("cod");
      setPaymentMethod("COD");
    }
  }, [step, paymentOptionsReady, paymentUi, onlineEnabled, onlineGateway, partialAvailable, codEnabled]);

  const handleCreateCodOrder = useCallback(async (): Promise<boolean> => {
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    paymentCompletedRef.current = false;
    setIsLoading(true);
    setError(null);

    // Cancel any previously initiated online pending order for this session
    if (pendingOnlineOrderRef.current?.orderId) {
      cancelPendingOrder(pendingOnlineOrderRef.current.orderId).catch(console.error);
      pendingOnlineOrderRef.current = null;
      try {
        sessionStorage.removeItem("active_pending_online_order");
      } catch {}
    }

    const activeCoupon = appliedCouponRef.current || appliedCoupon;
    if (activeCoupon) {
      const allowed = (activeCoupon.applicablePaymentMethods || 'both').toLowerCase();
      if (allowed === 'online') {
        handleRemoveCoupon();
        setError(`Coupon "${activeCoupon.code}" applies only to online payments and cannot be used with Cash on Delivery.`);
        setIsLoading(false);
        isSubmittingRef.current = false;
        return false;
      }
    }

    if (!codEnabled) {
      setError("Cash on Delivery is not enabled for this store.");
      setIsLoading(false);
      isSubmittingRef.current = false;
      return false;
    }

    // Validate cart has items
    if (!cartItems || cartItems.length === 0) {
      setError("Your cart is empty. Please add items before checkout.");
      setIsLoading(false);
      isSubmittingRef.current = false;
      return false;
    }

    // Validate prices
    if (subtotal <= 0) {
      setError("Invalid cart total. Please refresh the page and try again.");
      setIsLoading(false);
      isSubmittingRef.current = false;
      return false;
    }

    // Log price issues for debugging
    if (process.env.NODE_ENV === "development") {
      const zeroPriceItems = cartItems.filter((item) => item.price <= 0);
      if (zeroPriceItems.length > 0) {
        console.warn(
          "[Checkout] Items with 0 or negative price:",
          zeroPriceItems.map((i) => ({
            id: i.id,
            name: i.name,
            price: i.price,
          })),
        );
      }
    }

    try {
      if (hasUpsell && !upsellQuote) {
        setError("Unable to verify the recommended item offer. Please remove the item or refresh and try again.");
        return false;
      }

      const { orderItems, totalBundleDiscount, totalRegularSubtotal } =
        buildOrderItems();

      // COD orders only receive discounts from explicit applied coupons, bundles, or verified upsell offers.
      const overallDiscount = (appliedCoupon ? (discountAmount || 0) : 0) + totalBundleDiscount + upsellDiscount;

      if (process.env.NODE_ENV === "development") {
        console.log("[Checkout] Creating COD order:", {
          itemCount: orderItems.length,
          calculatedSubtotal: totalRegularSubtotal,
          prices: orderItems.map((i) => ({
            name: i.name,
            price: i.price,
            qty: i.quantity,
          })),
        });
      }

      let uid = userId;
      if (!uid) {
        const userResult = await createOrUpdateUser({
          phone,
          email: customerEmail,
          firstName: customerFirstName,
          lastName: customerLastName,
        });
        if (userResult.success && userResult.data) {
          uid = userResult.data.id;
          setUserId(uid);
          setUser(userResult.data);
        }
      }

      const result = await createCodOrder({
        userId: uid || userId || `temp_${phone}`,
        items: orderItems,
        totalAmount: Math.max(
          0,
          totalRegularSubtotal +
            codFee +
            effectiveShippingFee -
            overallDiscount,
        ),
        firstName: customerFirstName,
        lastName: customerLastName,
        email: customerEmail,
        phone,
        shippingAddress: {
          flatHouse: selectedAddress?.flatHouse || "",
          areaStreet: selectedAddress?.areaStreet || "",
          city: selectedAddress?.city || "",
          state: selectedAddress?.state || "",
          pincode: selectedAddress?.pincode || "",
        },
        couponCode: appliedCoupon?.code || undefined,
        discountAmount: overallDiscount || undefined,
      } as any);

      if (process.env.NODE_ENV === "development") {
        console.log("[Checkout] COD order result:", result);
      }

      if (result.success && result.orderId) {
        if (process.env.NODE_ENV === "development") {
          console.log(
            "[Checkout] Order success, setting orderSummary with subtotal:",
            totalRegularSubtotal,
          );
        }
        // Store order summary in a ref to preserve data even after state clears
        const capturedItems = [...cartItems];
        const capturedSubtotal = totalRegularSubtotal;
        const capturedDiscount = overallDiscount;
        const capturedCouponCode = appliedCoupon?.code || null;
        const capturedShippingFee = effectiveShippingFee;
        const capturedTotal = Math.max(
          0,
          totalRegularSubtotal +
            codFee +
            effectiveShippingFee -
            overallDiscount,
        );

        setOrderId(result.orderId);
        setOrderSummary({
          items: capturedItems,
          subtotal: capturedSubtotal,
          paymentMethod: "COD",
          discountAmount: capturedDiscount,
          couponCode: capturedCouponCode,
          shippingFee: capturedShippingFee,
          shippingLabel: shippingConfig.shippingLabel,
          total: capturedTotal,
        });

        if (process.env.NODE_ENV === "development") {
          console.log("[Checkout] After setOrderSummary, orderSummary:", {
            items: capturedItems.length,
            subtotal: capturedSubtotal,
            shippingFee: capturedShippingFee,
            total: capturedTotal,
          });
        }

        // Clear cart AFTER setting orderSummary
        clearCart();

        // Complete active cart tracking session
        const activeCartId = cartSessionId || (typeof window !== "undefined" ? sessionStorage.getItem("active_cart_id") : null);
        if (activeCartId) {
          completeCartSession(activeCartId).catch(console.error);
          if (typeof window !== "undefined") sessionStorage.removeItem("active_cart_id");
        }

        // Track Purchase event for Meta Pixel
        try {
          track("Purchase", {
            content_ids: capturedItems.map((item) => item.id),
            value: capturedSubtotal,
            currency: "INR",
            transaction_id: result.orderId,
            payment_method: "COD",
          });
        } catch (e) {
          console.warn("[Analytics] Failed to track Purchase:", e);
        }

        // Change step last
        setStep("success");

        if (process.env.NODE_ENV === "development") {
          console.log("[Checkout] Step changed to success");
        }
        return true;
      } else {
        throw new Error(result.message || "Failed to place order");
      }
    } catch (err: any) {
      setError(err.message || "Failed to place order");
      return false;
    } finally {
      setIsLoading(false);
      isSubmittingRef.current = false;
    }
  }, [
    cartItems,
    subtotal,
    buildOrderItems,
    discountAmount,
    upsellDiscount,
    hasUpsell,
    upsellQuote,
    phone,
    codFee,
    effectiveShippingFee,
    customerFirstName,
    customerLastName,
    customerEmail,
    selectedAddress,
    appliedCoupon,
    userId,
    clearCart,
    track,
    codEnabled,
  ]);

  const completeOnlineCheckout = useCallback((
    localOrderId: string,
    gateway: OnlineGateway,
    capturedSubtotal: number,
    capturedDiscount: number,
    partial?: { prepaidAmount: number; codDue: number } | null,
  ) => {
    if (paymentCompletedRef.current) return;
    paymentCompletedRef.current = true;
    const capturedItems = [...cartItems];
    const capturedShippingFee = effectiveShippingFee;
    const capturedTotal = Boolean(partial)
      ? (partialSplit?.total ?? capturedSubtotal + capturedShippingFee - capturedDiscount)
      : Math.max(0, capturedSubtotal + capturedShippingFee - capturedDiscount);

    setOrderId(localOrderId);
    setOrderSummary({
      items: capturedItems,
      subtotal: capturedSubtotal,
      paymentMethod: partial ? "PARTIAL" : gateway,
      discountAmount: capturedDiscount,
      couponCode: appliedCoupon?.code || null,
      shippingFee: capturedShippingFee,
      shippingLabel: shippingConfig.shippingLabel,
      total: capturedTotal,
      prepaidAmount: partial?.prepaidAmount,
      codDue: partial?.codDue,
    });
    pendingOnlineOrderRef.current = null;
    try {
      sessionStorage.removeItem("active_pending_online_order");
    } catch {}
    clearCart();

    const activeCartId = cartSessionId || (typeof window !== "undefined"
      ? sessionStorage.getItem("active_cart_id")
      : null);
    if (activeCartId) {
      completeCartSession(activeCartId).catch(console.error);
      sessionStorage.removeItem("active_cart_id");
    }

    try {
      track("Purchase", {
        content_ids: capturedItems.map((item) => item.id),
        value: Math.max(0, capturedSubtotal + effectiveShippingFee - capturedDiscount),
        currency: "INR",
        transaction_id: localOrderId,
        payment_method: partial ? "PARTIAL" : gateway,
      });
    } catch (analyticsError) {
      console.warn("[Analytics] Failed to track Purchase:", analyticsError);
    }
    setStep("success");
  }, [appliedCoupon, cartItems, cartSessionId, clearCart, effectiveShippingFee, track]);

  const handleInitiateOnlinePayment = useCallback(async (
    gateway: OnlineGateway,
    options?: { partial?: boolean },
  ): Promise<boolean> => {
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    paymentCompletedRef.current = false;
    setIsLoading(true);
    setError(null);

    if (!onlineEnabled) {
      setError("Online payment is not enabled for this store.");
      setIsLoading(false);
      isSubmittingRef.current = false;
      return false;
    }

    // Validate cart has items and valid prices
    if (!cartItems || cartItems.length === 0) {
      setError("Your cart is empty. Please add items before checkout.");
      setIsLoading(false);
      isSubmittingRef.current = false;
      return false;
    }

    if (subtotal <= 0) {
      setError("Invalid cart total. Please refresh the page and try again.");
      setIsLoading(false);
      isSubmittingRef.current = false;
      return false;
    }

    try {
      const existingPending = pendingOnlineOrderRef.current;
      const ordId = existingPending?.orderNumber || `ORD-${Date.now().toString(36).toUpperCase()}`;
      const txnId = ordId.slice(-12).toUpperCase();
      if (existingPending?.orderId) {
        setPendingOrderId(existingPending.orderId);
      } else {
        setPendingOrderId(ordId);
      }

      let uid = userId;
      if (!uid) {
        const userResult = await createOrUpdateUser({
          phone,
          email: customerEmail,
          firstName: customerFirstName,
          lastName: customerLastName,
        });
        if (userResult.success && userResult.data) {
          uid = userResult.data.id;
          setUserId(uid);
          setUser(userResult.data);
        }
      }

      if (!uid) {
        throw new Error("Failed to create user");
      }

      if (hasUpsell && !upsellQuote) {
        throw new Error("Unable to verify the recommended item offer. Please remove the item or refresh and try again.");
      }

      const { orderItems, totalBundleDiscount, totalRegularSubtotal } =
        buildOrderItems();

      const isPartial = Boolean(options?.partial);
      if (isPartial && !partialSplit) {
        throw new Error("Partial payment is not available for this order.");
      }
      const lineTotal = orderItems.reduce(
        (sum, item) => sum + Number(item.price) * item.quantity,
        0,
      );
      const preGatewayDiscount = discountAmount + upsellDiscount;
      const gatewayDiscount = isPartial
        ? (partialSplit?.discountAmount || 0)
        : Math.round(totalRegularSubtotal * (onlineDiscountPercent / 100));
      const overallDiscount = isPartial
        ? preGatewayDiscount + gatewayDiscount
        : preGatewayDiscount + totalBundleDiscount + gatewayDiscount;
      const payableTotal = isPartial && partialSplit
        ? partialSplit.total
        : Math.max(0, totalRegularSubtotal + effectiveShippingFee - overallDiscount);

      const result = await createOrder({
        userId: uid,
        items: orderItems,
        totalAmount: payableTotal,
        subtotal: isPartial ? lineTotal : totalRegularSubtotal,
        tax: 0,
        shipping: effectiveShippingFee,
        paymentMethod: isPartial ? "PARTIAL" : gateway,
        firstName: customerFirstName,
        lastName: customerLastName,
        email: customerEmail,
        phone,
        shippingAddress: {
          flatHouse: selectedAddress?.flatHouse || "",
          areaStreet: selectedAddress?.areaStreet || "",
          city: selectedAddress?.city || "",
          state: selectedAddress?.state || "",
          pincode: selectedAddress?.pincode || "",
        },
        payuTxnId: gateway === "PAYU" ? txnId : undefined,
        couponCode: appliedCoupon?.code || undefined,
        discountAmount: overallDiscount || undefined,
        preGatewayDiscountAmount: isPartial ? preGatewayDiscount : undefined,
        existingOrderId: existingPending?.orderId || undefined,
        orderNumber: existingPending?.orderNumber || ordId,
      });

      if (!result.success || !result.data) {
        throw new Error(result.message || "Failed to create payment order");
      }

      const localOrderId = result.data.id;
      const activeOrderNumber = result.data.orderNumber || ordId;
      pendingOnlineOrderRef.current = {
        orderId: localOrderId,
        orderNumber: activeOrderNumber,
      };
      setPendingOrderId(localOrderId);
      try {
        sessionStorage.setItem("active_pending_online_order", JSON.stringify({
          orderId: localOrderId,
          orderNumber: activeOrderNumber,
        }));
      } catch {}

      if (gateway === "PAYU") {
        const payUResult = await initiatePayUPayment({
          orderId: localOrderId,
          firstName: customerFirstName,
          email: customerEmail,
          phone: `+91${phone}`,
          productinfo: cartItems.length > 1
            ? `${cartItems.length} items`
            : cartItems[0]?.name || "Products",
        });
        if (!payUResult.success || !payUResult.data) {
          throw new Error(payUResult.message || "Failed to initiate PayU");
        }
        setPayUData(payUResult.data);
        return true;
      }

      if (gateway === "RAZORPAY") {
        const razorpayResult = await initiateRazorpayPayment(localOrderId);
        if (!razorpayResult.success || !razorpayResult.data) {
          throw new Error(razorpayResult.message || "Failed to initiate Razorpay");
        }
        const RazorpayCheckout = (window as any).Razorpay;
        if (!RazorpayCheckout) throw new Error("Razorpay checkout is still loading. Please try again.");

        const checkout = new RazorpayCheckout({
          key: razorpayResult.data.keyId,
          order_id: razorpayResult.data.orderId,
          amount: razorpayResult.data.amount,
          currency: razorpayResult.data.currency || "INR",
          name: razorpayResult.data.storeName || "Store",
          description: `Order ${result.data.orderNumber || localOrderId}`,
          prefill: {
            name: `${customerFirstName} ${customerLastName}`.trim(),
            email: customerEmail,
            contact: phone,
          },
          theme: { color: "#2563eb" },
          handler: async (response: any) => {
            setIsLoading(true);
            const verified = await verifyRazorpayPayment({
              localOrderId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (verified.success) {
              completeOnlineCheckout(
                localOrderId,
                gateway,
                totalRegularSubtotal,
                overallDiscount,
                isPartial ? partialSplit : null,
              );
            } else {
              setError(verified.message || "Razorpay payment verification failed");
            }
            setIsLoading(false);
          },
          modal: { ondismiss: () => setIsLoading(false) },
        });
        checkout.on("payment.failed", (response: any) => {
          setError(response?.error?.description || "Razorpay payment failed. Please try again.");
          setIsLoading(false);
        });
        checkout.open();
        return true;
      }

      const cashfreeResult = await initiateCashfreePayment(localOrderId, {
        id: uid,
        name: customerLastName && customerFirstName.toLowerCase().endsWith(customerLastName.toLowerCase())
          ? customerFirstName.trim()
          : `${customerFirstName} ${customerLastName}`.trim(),
        email: customerEmail,
        phone,
      });
      if (!cashfreeResult.success || !cashfreeResult.data) {
        throw new Error(cashfreeResult.message || "Failed to initiate Cashfree");
      }
      const cashfreeFactory = (window as any).Cashfree;
      if (!cashfreeFactory) throw new Error("Cashfree checkout is still loading. Please try again.");
      const cashfree = cashfreeFactory({ mode: cashfreeResult.data.environment });
      const checkoutResult = await cashfree.checkout({
        paymentSessionId: cashfreeResult.data.paymentSessionId,
        redirectTarget: "_modal",
      });
      if (checkoutResult?.error) {
        throw new Error(checkoutResult.error.message || "Cashfree payment was not completed");
      }
      const verified = await verifyCashfreePayment(localOrderId, cashfreeResult.data.orderId);
      if (!verified.success) {
        throw new Error(verified.message || "Cashfree payment verification failed");
      }
      completeOnlineCheckout(
        localOrderId,
        gateway,
        totalRegularSubtotal,
        overallDiscount,
        isPartial ? partialSplit : null,
      );
      return true;
    } catch (err: any) {
      setError(err.message || "Failed to initiate payment");
      return false;
    } finally {
      setIsLoading(false);
      isSubmittingRef.current = false;
    }
  }, [
    cartItems,
    subtotal,
    buildOrderItems,
    discountAmount,
    upsellDiscount,
    hasUpsell,
    upsellQuote,
    onlineDiscountPercent,
    effectiveShippingFee,
    customerFirstName,
    customerLastName,
    customerEmail,
    selectedAddress,
    appliedCoupon,
    userId,
    phone,
    completeOnlineCheckout,
    onlineEnabled,
    partialSplit,
  ]);

  const handleFinalOrderClick = async (action: PaymentAction) => {
    if (isLoading || isSubmittingRef.current) return;
    if (action === 'COD' && !codEnabled) {
      setError("Cash on Delivery is not enabled for this store.");
      return;
    }
    if (action === 'PARTIAL' && (!partialAvailable || !onlineGateway)) {
      setError("Partial payment is not available for this order.");
      return;
    }
    if (action !== 'COD' && action !== 'PARTIAL' && !onlineGateway) {
      setError("Online payment is not enabled for this store.");
      return;
    }
    setPendingAction(action);
    if (action === 'COD') {
      const activeCoupon = appliedCouponRef.current || appliedCoupon;
      if (activeCoupon && (activeCoupon.applicablePaymentMethods || 'both').toLowerCase() === 'online') {
        const code = activeCoupon.code;
        handleRemoveCoupon();
        setError(`Coupon "${code}" applies only to online payments and cannot be used with Cash on Delivery.`);
        return;
      }
      setPaymentMethod('COD');
    }
    if (action === 'PARTIAL') setPaymentMethod('PARTIAL');
    if (isSessionVerified || !orderOtpEnabled) {
      if (action === 'COD') {
        await handleCreateCodOrder();
      } else if (action === 'PARTIAL' && onlineGateway) {
        await handleInitiateOnlinePayment(onlineGateway, { partial: true });
      } else if (action !== 'PARTIAL') {
        await handleInitiateOnlinePayment(action);
      }
      return;
    }
    setError(null);
    setOtp(['', '', '', '']);
    setOtpChannel('sms');
    setOtpVerified(false);
    setIsOtpModalOpen(true);
    setIsLoading(true);
    try {
      const res = await sendOtp({ phone });
      if (res.success) {
        if (res.sessionId) setSessionId(res.sessionId);
        setResendTimer(30);
        setTimeout(() => otpRefs.current[0]?.focus(), 100);
      } else {
        setError(res.message || 'Failed to send verification code');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleProceedToPay = () => {
    if (isLoading || isSubmittingRef.current) return;
    if (!hasDeliveryAddress) {
      openAddressSheet();
      return;
    }
    if (paymentUi === "cod") {
      void handleFinalOrderClick("COD");
      return;
    }
    if (paymentUi === "partial") {
      void handleFinalOrderClick("PARTIAL");
      return;
    }
    if (onlineGateway && paymentUi === "online") {
      void handleFinalOrderClick(onlineGateway);
      return;
    }
    setError("Select a payment method to continue.");
  };

  const selectPaymentUi = (ui: Exclude<PaymentUi, null>) => {
    setPaymentUi(ui);
    setError(null);
    setPendingOrderId(null);

    const activeCoupon = appliedCouponRef.current || appliedCoupon;
    if (activeCoupon) {
      const allowed = (activeCoupon.applicablePaymentMethods || "both").toLowerCase();
      if (allowed === "online" && ui === "cod") {
        const removedCode = activeCoupon.code;
        handleRemoveCoupon();
        setError(`Coupon "${removedCode}" is only valid on online payments and has been removed.`);
        setCouponError(`Coupon "${removedCode}" was removed because it applies only to online payments.`);
      } else if (allowed === "cod" && ui !== "cod") {
        const removedCode = activeCoupon.code;
        handleRemoveCoupon();
        setError(`Coupon "${removedCode}" is only valid on Cash on Delivery orders and has been removed.`);
        setCouponError(`Coupon "${removedCode}" was removed because it applies only to Cash on Delivery (COD) orders.`);
      }
    }

    if (ui === "cod") {
      setPaymentMethod("COD");
      return;
    }
    if (ui === "partial") {
      setPaymentMethod("PARTIAL");
      return;
    }
    if (onlineGateway) setPaymentMethod(onlineGateway);
  };

  const handleFinalOtpVerify = async () => {
    const otpCode = otp.join('');
    if (!otpCode || otpCode.length !== 4) {
      setError('Please enter the 4-digit verification code');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const result = await verifyOtp({ phone, code: otpCode, sessionId: sessionId || undefined });
      if (!result.success) {
        setError(result.message || 'Invalid OTP code');
        return;
      }
      await createSession(phone, deviceId);
      setIsSessionVerified(true);
      setOtpVerified(true);

      let placed = false;
      if (pendingAction === 'COD') {
        placed = await handleCreateCodOrder();
      } else if (pendingAction === 'PARTIAL' && onlineGateway) {
        placed = await handleInitiateOnlinePayment(onlineGateway, { partial: true });
      } else if (pendingAction && pendingAction !== "PARTIAL") {
        placed = await handleInitiateOnlinePayment(pendingAction);
      }
      if (placed) {
        setIsOtpModalOpen(false);
      }
    } catch (err: any) {
      setError(err.message || 'Verification failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const renderAddressSheet = () => (
    <div
      className="checkout__sheet-overlay"
      data-lenis-prevent
      onClick={(e) => { if (e.target === e.currentTarget) closeAddressSheet(); }}
      onKeyDown={handleAddressSheetKeyDown}
    >
      <div
        ref={addressSheetRef}
        className="checkout__sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-address-title"
        tabIndex={-1}
      >
        <button type="button" className="checkout__sheet-close" onClick={closeAddressSheet} aria-label="Close address form">
          <X size={20} />
        </button>
        <h2 id="checkout-address-title" className="checkout__sheet-title">
          {selectedAddress ? "Edit Address" : "Add New Address"}
        </h2>

        <form
          className="checkout__section--new-address checkout__sheet-form"
          noValidate
          onSubmit={(e) => { e.preventDefault(); if (!isLoading) handleSaveDeliveryAddress(); }}
        >
          <div className="checkout__sheet-body">
            <div className="checkout__new-address-form" onChange={() => setAddressError(null)}>
              <div className="checkout__new-field">
                <input
                  id="checkout-pincode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  className="checkout__new-input"
                  value={addressForm.pincode}
                  onChange={handlePincodeChange}
                  maxLength={6}
                  placeholder="6-digit PIN code"
                />
                <label className="checkout__new-label" htmlFor="checkout-pincode">Pincode*</label>
                {pinStatus === 'loading' && (
                  <Loader2 size={18} className="checkout__new-check animate-spin" />
                )}
                {pinStatus !== 'failed' && addressForm.pincode.length === 6 && addressForm.city && (
                  <CheckCircle2 size={18} className="checkout__new-check" color="#10b981" fill="#d1fae5" />
                )}
              </div>

              <div className="checkout__pin-result" aria-live="polite">
                {pinStatus === 'loading' && (
                  <span className="checkout__pin-note">Finding your city and state…</span>
                )}
                {pinStatus !== 'failed' && addressForm.city && addressForm.state && (
                  <span className="checkout__pin-location">
                    <MapPin size={14} />
                    {addressForm.city}, {addressForm.state}
                  </span>
                )}
                {pinStatus === 'failed' && (
                  <span className="checkout__pin-warning">
                    We couldn&apos;t find this pincode. Check it, or enter your city and state.
                  </span>
                )}
              </div>

              {/* City and state are typed by hand only when the pincode lookup fails */}
              {pinStatus === 'failed' && (
                <div className="checkout__new-row">
                  <div className="checkout__new-field">
                    <input
                      id="checkout-city"
                      type="text"
                      autoComplete="address-level2"
                      className="checkout__new-input"
                      value={addressForm.city}
                      onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                      placeholder="City"
                    />
                    <label className="checkout__new-label" htmlFor="checkout-city">City*</label>
                  </div>
                  <div className="checkout__new-field">
                    <input
                      id="checkout-state"
                      type="text"
                      autoComplete="address-level1"
                      list="checkout-states"
                      className="checkout__new-input"
                      value={addressForm.state}
                      onChange={(e) => setAddressForm({ ...addressForm, state: e.target.value })}
                      placeholder="State"
                    />
                    <label className="checkout__new-label" htmlFor="checkout-state">State*</label>
                    <datalist id="checkout-states">
                      {indianStates.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                </div>
              )}

              <div className="checkout__new-field">
                <input
                  id="checkout-full-name"
                  type="text"
                  autoComplete="name"
                  className="checkout__new-input"
                  value={addressName}
                  onChange={(e) => setAddressName(e.target.value)}
                  placeholder="Name of the person receiving it"
                />
                <label className="checkout__new-label" htmlFor="checkout-full-name">Full Name*</label>
              </div>

              <div className="checkout__new-field">
                <textarea
                  id="checkout-full-address"
                  autoComplete="street-address"
                  rows={2}
                  className="checkout__new-input checkout__new-input--multiline"
                  value={addressForm.flatHouse}
                  onChange={(e) => setAddressForm({ ...addressForm, flatHouse: e.target.value.replace(/[\r\n]+/g, ' '), areaStreet: '' })}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                  placeholder="House or flat no., building, street, area"
                />
                <label className="checkout__new-label" htmlFor="checkout-full-address">Full Address*</label>
              </div>
            </div>
          </div>

          <div className="checkout__sheet-footer">
            {addressError && <span className="checkout__error" role="alert">{addressError}</span>}
            <button type="submit" className="checkout__sheet-submit" disabled={isLoading}>
              {isLoading ? <Loader2 className="animate-spin" size={18} /> : "Deliver Here"}
            </button>
            <p className="checkout__legal">By proceeding, I agree to T&amp;C &amp; Privacy Policy</p>
          </div>
        </form>
      </div>
    </div>
  );

  const renderDeliveryCard = () => {
    if (!hasDeliveryAddress) {
      return (
        <>
          <div className="checkout__addr-head">
            <h2>Your Address</h2>
          </div>
          <div className="checkout__deliver">
            <div className="checkout__deliver-main">
              <span className="checkout__deliver-icon"><MapPin size={18} /></span>
              <div className="checkout__deliver-copy">
                <p className="checkout__deliver-name">Add Delivery Address</p>
                <p className="checkout__deliver-line">Where should we send your order?</p>
              </div>
              <button type="button" className="checkout__deliver-btn" onClick={openAddressSheet}>
                Add
              </button>
            </div>
          </div>
        </>
      );
    }

    const addressLine = [
      formatAddressStreet(selectedAddress),
      selectedAddress.city,
      selectedAddress.state,
      selectedAddress.pincode,
    ].filter(Boolean).join(", ");
    const displayName = `${customerFirstName} ${customerLastName}`.trim();
    const displayPhone = phone ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : "";

    return (
      <>
        <div className="checkout__addr-head">
          <h2>Your Address</h2>
        </div>
        <div className="checkout__deliver">
          <div className="checkout__deliver-main">
            <span className="checkout__deliver-icon"><MapPin size={18} /></span>
            <div className="checkout__deliver-copy">
              <div className="checkout__deliver-head">
                <p className="checkout__deliver-name">Deliver to {displayName}</p>
                <button type="button" className="checkout__deliver-btn" onClick={openAddressSheet}>
                  Change
                </button>
              </div>
              <p className="checkout__deliver-line">{addressLine}</p>
              {displayPhone && <p className="checkout__deliver-phone">{displayPhone}</p>}
            </div>
          </div>
          <div className="checkout__addr-eta">
            <Truck size={16} strokeWidth={2} />
            <span>{effectiveShippingFee === 0 ? "Free delivery in 3–6 days" : "Deliver in 3–6 days"}</span>
            {effectiveShippingFee === 0 && <em className="checkout__deliver-free">Free</em>}
          </div>
        </div>
      </>
    );
  };

  if (!buyNowChecked || !isHydrated) {
    return (
      <div className="checkout">
        <h1 className="checkout__title">Checkout</h1>
      </div>
    );
  }

  if (cartItems.length === 0 && step !== "success") {
    return (
      <div className="checkout">
        <h1 className="checkout__title">Checkout</h1>
        <div className="checkout__empty">
          <ShoppingBag size={64} className="checkout__empty-icon" />
          <h2>Your cart is empty</h2>
          <p>Add some beautiful pieces to get started</p>
          <Link href="/catalogue" className="checkout__empty-btn">
            Browse Collection
          </Link>
        </div>
      </div>
    );
  }

  const payableTotal = paymentUi === "partial" && partialSplit
    ? partialSplit.total
    : Math.max(
        0,
        displaySubtotal +
          effectiveShippingFee +
          (paymentUi === "cod" ? codFee : 0) -
          displayDiscountTotal,
      );
  const onlineSaveAmount = Math.round(displaySubtotal * (onlineDiscountPercent / 100));
  const offerCount = availableOffers.length + (onlineSaveAmount > 0 ? 1 : 0);

  // Collapsed order summary shown under the mobile number card
  const bagItemCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const bagImage = cartItems[0]?.images?.[0];
  const compareAtSavings = cartItems.reduce(
    (acc, item) =>
      acc +
      (item.type !== "BUNDLE" && Number(item.compareAtPrice) > item.price
        ? (Number(item.compareAtPrice) - item.price) * item.quantity
        : 0),
    0,
  );
  const bagSavings = Math.round(compareAtSavings + displayDiscountTotal);

  return (
    <div className={`checkout${step === "identify" ? " checkout--identify" : ""}${step === "payment" || step === "success" ? " checkout--clean" : ""}${step === "payment" ? " checkout--payment" : ""}`}>
      {successNotice && (
        <div className="checkout__success-banner" role="status">
          Order placed successfully
        </div>
      )}
      <h1 className="checkout__title">Checkout</h1>

      {step === "payment" && isAddressOpen && renderAddressSheet()}

      <div className="checkout__layout">
        <div className="checkout__form">
          {step === "success" && orderSummary && (
            <SuccessStep
              orderId={orderId}
              paymentMethod={orderSummary.paymentMethod === "PARTIAL" ? "Partial payment" : orderSummary.paymentMethod}
              amount={
                orderSummary.prepaidAmount && orderSummary.codDue
                  ? orderSummary.prepaidAmount + orderSummary.codDue
                  : undefined
              }
              prepaidAmount={orderSummary.prepaidAmount}
              codDue={orderSummary.codDue}
            />
          )}

          {step === 'identify' && (
            <section className="checkout__section checkout__section--sticky">
              <h3 className="checkout__verification-title">Enter Your Mobile Number</h3>
              <p className="checkout__verification-desc">
                Provide your mobile number to begin checkout.<br />
                You&apos;ll verify via OTP at order confirmation.
              </p>

              <div className="checkout__verification-badges">
                <div className="checkout__badge-item">
                  <div className="checkout__badge-icon-wrapper">
                    <ShieldCheck size={16} className="checkout__badge-icon" />
                  </div>
                  <div className="checkout__badge-text">
                    <span>Secure</span>
                    <span>Verification</span>
                  </div>
                </div>
                <div className="checkout__badge-divider" />
                <div className="checkout__badge-item">
                  <div className="checkout__badge-icon-wrapper">
                    <PhoneCall size={16} className="checkout__badge-icon" />
                  </div>
                  <div className="checkout__badge-text">
                    <span>No Spam</span>
                    <span>Calls</span>
                  </div>
                </div>
                <div className="checkout__badge-divider" />
                <div className="checkout__badge-item">
                  <div className="checkout__badge-icon-wrapper">
                    <Lock size={16} className="checkout__badge-icon" />
                  </div>
                  <div className="checkout__badge-text">
                    <span>OTP Required for</span>
                    <span>Delivery Updates</span>
                  </div>
                </div>
              </div>

              <div className="checkout__phone-input-container">
                <div className="checkout__country-selector">
                  <IndiaFlag />
                  <span className="checkout__country-code">+91</span>
                  <ChevronDown size={14} className="checkout__caret" />
                </div>
                <div className="checkout__phone-divider" />
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  aria-label="Mobile number"
                  value={phone.length > 5 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone}
                  onChange={(e) => setPhone(normalizeMobileInput(e.target.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !isLoading) handleIdentifySubmit(); }}
                  placeholder="98765 43210"
                  className="checkout__phone-field"
                />
              </div>
              {error && <span className="checkout__error" role="alert">{error}</span>}

              <div className="checkout__step-sticky">
                <button className="checkout__send-otp-btn" onClick={handleIdentifySubmit} disabled={isLoading}>
                  {isLoading ? <Loader2 className="animate-spin" size={18} /> : 'Continue'}
                </button>
                <div className="checkout__powered-by-wrapper">
                  <div className="checkout__powered-by">
                    <span className="checkout__powered-by-text">Powered by</span>
                    <img src="/evoc-logo.png" alt="EvocLabs" className="checkout__evoc-logo" />
                  </div>
                </div>
              </div>
            </section>
          )}

          {step === 'verify' && (
            <section className="checkout__section checkout__section--sticky">
              <h3 className="checkout__verification-title">Verify Your Phone Number</h3>
              <p className="checkout__verification-desc">
                We&apos;ve sent a 4-digit code to +91 {phone.slice(0, 5)} {phone.slice(5)}
              </p>

              <div className="checkout__otp-inputs" style={{ margin: '24px 0 12px' }}>
                {[0, 1, 2, 3].map((index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      if (el) otpRefs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={otp[index] || ''}
                    onChange={(e) => handleOtpChange(index, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(index, e)}
                    onFocus={(e) => e.target.select()}
                    className={`checkout__otp-digit ${error ? 'error' : ''}`}
                  />
                ))}
              </div>
              {error && <span className="checkout__error" style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>{error}</span>}

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '24px' }}>
                <button className="checkout__resend" onClick={handleSendOtp} disabled={resendTimer > 0 || isLoading}>
                  {resendTimer > 0 ? `Resend OTP in ${resendTimer}s` : 'Resend OTP'}
                </button>
              </div>

              <div className="checkout__step-sticky">
                <button className="checkout__send-otp-btn" onClick={handleVerifyOtp} disabled={isLoading || otp.join('').length !== 4}>
                  {isLoading ? <Loader2 className="animate-spin" size={18} /> : 'Verify & continue'}
                </button>
                <div className="checkout__powered-by-wrapper">
                  <div className="checkout__powered-by">
                    <span className="checkout__powered-by-text">Powered by</span>
                    <img src="/evoc-logo.png" alt="EvocLabs" className="checkout__evoc-logo" />
                  </div>
                </div>
              </div>
            </section>
          )}

          {step === "payment" && (
            <div className="checkout__pay-sheet">
              <div className="checkout__pay-group">
                {renderDeliveryCard()}
              </div>

              <button type="button" className="checkout__offers-tab" onClick={() => setOffersOpen(true)}>
                <Tag size={18} />
                <span className="checkout__offers-tab-copy">
                  <strong>
                    {appliedCoupon
                      ? `${appliedCoupon.code} applied`
                      : onlineSaveAmount > 0
                        ? `Save up to ₹${onlineSaveAmount.toLocaleString("en-IN")}`
                        : "Offers for you"}
                  </strong>
                  <em>
                    {appliedCoupon
                      ? `You save ₹${discountAmount.toLocaleString("en-IN")}`
                      : `${offerCount} offer${offerCount === 1 ? "" : "s"} available`}
                  </em>
                </span>
                <span className="checkout__offers-tab-cta">OFFERS <ChevronRight size={13} /></span>
              </button>

              <div className="checkout__pay-group">
              <div className="checkout__pay-head">
                <h2>Payment Method</h2>
                <span className="checkout__pay-safe"><ShieldCheck size={13} /> 100% SAFE PAYMENTS</span>
              </div>

              {!paymentOptionsReady && (
                <p className="checkout__pay-empty">Loading payment methods...</p>
              )}

              {paymentOptionsReady && !codEnabled && !onlineEnabled && !partialAvailable && (
                <p className="checkout__pay-empty">
                  No payment methods are available right now. Please contact the store.
                </p>
              )}

              {onlineEnabled && (
                <button
                  type="button"
                  className={`checkout__pay-row ${paymentUi === "online" ? "is-active" : ""}`}
                  onClick={() => selectPaymentUi("online")}
                >
                  <span className="checkout__pay-radio" aria-hidden />
                  <span className="checkout__pay-row-body">
                    <span className="checkout__pay-row-top">
                      <span className="checkout__pay-row-title">Online Payment</span>
                      {onlineSaveAmount > 0 && (
                        <span className="checkout__pay-save">
                          {onlineDiscountPercent}% off up to ₹{onlineSaveAmount.toLocaleString("en-IN")}
                        </span>
                      )}
                    </span>
                    <span className="checkout__pay-inline">
                      <span className="checkout__pay-logos" aria-hidden>
                        <img src="/UPI.svg" alt="" />
                        <img src="/PhonePe.svg" alt="" />
                        <img src="/RuPay.svg" alt="" />
                      </span>
                      <span className="checkout__pay-sub">
                        {onlineGateway ? `UPI, cards & more via ${gatewayLabels[onlineGateway]}` : "UPI, cards & more"}
                      </span>
                    </span>
                  </span>
                </button>
              )}

              {partialAvailable && partialSplit && (
                <button
                  type="button"
                  className={`checkout__pay-row ${paymentUi === "partial" ? "is-active" : ""}`}
                  onClick={() => selectPaymentUi("partial")}
                >
                  <span className="checkout__pay-radio" aria-hidden />
                  <span className="checkout__pay-row-body">
                    <span className="checkout__pay-row-top">
                      <span className="checkout__pay-row-title">Partial Payment</span>
                      {partialSplit.discountAmount > 0 && (
                        <span className="checkout__pay-save">
                          ₹{partialSplit.discountAmount.toLocaleString("en-IN")} off on delivery
                        </span>
                      )}
                    </span>
                    <span className="checkout__pay-sub">
                      Pay ₹{partialSplit.prepaidAmount.toLocaleString("en-IN")} now · ₹{partialSplit.codDue.toLocaleString("en-IN")} on delivery
                    </span>
                  </span>
                </button>
              )}

              {codEnabled && (
                <button
                  type="button"
                  className={`checkout__pay-row ${paymentUi === "cod" ? "is-active" : ""}`}
                  onClick={() => selectPaymentUi("cod")}
                >
                  <span className="checkout__pay-radio" aria-hidden />
                  <span className="checkout__pay-row-body">
                    <span className="checkout__pay-row-title">Cash on Delivery</span>
                    <span className="checkout__pay-sub">
                      {codFee > 0 ? `Pay when you receive · + ₹${codFee} fee` : "Pay when you receive"}
                    </span>
                  </span>
                </button>
              )}
              </div>

              <UpsellRecommendations
                placement="checkout"
                variant="checkout"
                cartItems={cartItems}
                quote={upsellQuote}
                quoteLoading={upsellQuoteLoading}
                onAdd={(item, quantity, variants) => {
                  if (buyNowItems) {
                    setBuyNowItems((prev) => {
                      const list = prev || [];
                      const existing = list.find((line) =>
                        sameCartLine(line, item.id, variants || {}, item.variantId, Boolean(item.isUpsell)),
                      );
                      if (existing) {
                        return list.map((line) =>
                          sameCartLine(line, item.id, variants || {}, item.variantId, Boolean(item.isUpsell))
                            ? { ...line, quantity: line.quantity + quantity }
                            : line,
                        );
                      }
                      return [...list, { ...item, quantity, variants }];
                    });
                  } else {
                    addToCart(item, quantity, variants, { openDrawer: false });
                  }
                }}
              />
              {hasUpsell && !upsellQuoteLoading && !upsellQuote && (
                <p className="checkout__error" role="status">
                  Unable to verify the recommended item offer. Remove the item or refresh and try again.
                </p>
              )}
              {error && (
                <span className="checkout__error" style={{ display: "block" }}>{error}</span>
              )}
              {error && (error.includes("Unable to verify") || error.includes("stock")) && (
                <Link href="/catalogue" className="checkout__btn-secondary">
                  Go Back to Shop
                </Link>
              )}

              <div className="checkout__product-summary">
                <h3>Product Summary</h3>
                <div className="checkout__product-summary-list">
                  {cartItems.map((item) => (
                    <div key={`${item.id}-${item.variantId || JSON.stringify(item.variants || {})}-${Boolean(item.isUpsell)}`} className="checkout__product-summary-item">
                      {item.images?.[0] || item.image ? (
                        <img src={item.images?.[0] || item.image} alt={item.name} />
                      ) : (
                        <ShoppingBag size={16} />
                      )}
                      <div>
                        <p>
                          {item.name}
                          {(item.isFreeGift || item.id === appliedGiftItem?.id) && (
                            <span style={{ marginLeft: "8px", background: "#dcfce7", color: "#15803d", fontSize: "0.72rem", padding: "2px 7px", borderRadius: "4px", fontWeight: "600" }}>Free Gift</span>
                          )}
                        </p>
                        <span>{item.quantity} × ₹{item.price.toLocaleString("en-IN")}</span>
                      </div>
                      <strong>₹{(item.price * item.quantity).toLocaleString("en-IN")}</strong>
                    </div>
                  ))}
                </div>
                <div className="checkout__product-summary-rows">
                  <div><span>Subtotal</span><span>₹{displaySubtotal.toLocaleString("en-IN")}</span></div>
                  {displayDiscountTotal > 0 && (
                    <div className="is-green">
                      <span>{paymentUi === "partial" && partialDiscountAmount > 0 ? "Partial Discount" : "Discount"}</span>
                      <span>-₹{displayDiscountTotal.toLocaleString("en-IN", { minimumFractionDigits: displayDiscountTotal % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  {paymentUi === "cod" && codFee > 0 && (
                    <div><span>COD Fee</span><span>₹{codFee}</span></div>
                  )}
                  {paymentUi === "partial" && partialSplit && (
                    <>
                      <div><span>Pay online now</span><span>₹{partialSplit.prepaidAmount.toLocaleString("en-IN")}</span></div>
                      <div><span>Pay on delivery</span><span>₹{partialSplit.codDue.toLocaleString("en-IN")}</span></div>
                    </>
                  )}
                  <div className={effectiveShippingFee === 0 ? "is-green" : ""}>
                    <span>Shipping</span>
                    <span>{effectiveShippingFee === 0 ? "FREE" : `₹${effectiveShippingFee}`}</span>
                  </div>
                  <div className="is-total">
                    <span>Total</span>
                    <span>₹{payableTotal.toLocaleString("en-IN", { minimumFractionDigits: payableTotal % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>

              <div className="checkout__trust">
                <div className="checkout__trust-item">
                  <span className="checkout__trust-icon"><IndianRupee size={18} /></span>
                  <strong>Lowest Price</strong>
                  <small>Best value, always</small>
                </div>
                <div className="checkout__trust-item">
                  <span className="checkout__trust-icon"><Truck size={18} /></span>
                  <strong>Next day dispatch</strong>
                  <small>Faster than expected</small>
                </div>
                <div className="checkout__trust-item">
                  <span className="checkout__trust-icon checkout__trust-icon--badge"><Award size={18} /></span>
                  <strong>Superior Quality</strong>
                  <small>Built to last</small>
                </div>
              </div>

              <div className="checkout__pay-sticky">
                <button
                  type="button"
                  className="checkout__pay-proceed"
                  onClick={handleProceedToPay}
                  disabled={isLoading || (hasDeliveryAddress && !paymentUi)}
                >
                  {isLoading ? <Loader2 className="animate-spin" size={18} /> : !hasDeliveryAddress ? "Add Delivery Address" : paymentUi === "partial" && partialSplit ? `Pay ₹${partialSplit.prepaidAmount.toLocaleString("en-IN")} now` : "Confirm Order"}
                </button>
                <div className="checkout__pay-meta">
                  <span><Lock size={12} /> Secure &amp; Encrypted</span>
                  <div className="checkout__powered-by">
                    <span>Powered by</span>
                    <img src="/evoc-logo.png" alt="EvocLabs" className="checkout__evoc-logo" />
                  </div>
                </div>
              </div>

              {offersOpen && (
                <div className="checkout__offers-overlay" onClick={(e) => { if (e.target === e.currentTarget) setOffersOpen(false); }}>
                  <div className="checkout__offers-modal" role="dialog" aria-label="Offers">
                    <div className="checkout__offers-modal-head">
                      <h3>Offers</h3>
                      <button type="button" onClick={() => setOffersOpen(false)} aria-label="Close offers"><X size={18} /></button>
                    </div>
                    <div className="checkout__offers-modal-body">
                      {onlineSaveAmount > 0 && (
                        <div className="checkout__offer-card">
                          <div>
                            <strong>{onlineDiscountPercent}% off on online payment</strong>
                            <span>Save up to ₹{onlineSaveAmount.toLocaleString("en-IN")} when you pay online</span>
                          </div>
                        </div>
                      )}
                      {availableOffers.map((offer) => {
                        const title = offer.title || (offer.type === "PERCENTAGE" ? `${offer.value}% OFF` : offer.type === "FLAT" ? `₹${offer.value} OFF` : offer.code);
                        const applied = appliedCoupon?.code === offer.code;
                        return (
                          <div key={offer.id || offer.code} className="checkout__offer-card">
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <strong>{title}</strong>
                                {offer.applicablePaymentMethods === 'online' && (
                                  <span style={{ fontSize: '10px', background: 'rgba(59, 130, 246, 0.1)', color: '#2563eb', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>Online only</span>
                                )}
                                {offer.applicablePaymentMethods === 'cod' && (
                                  <span style={{ fontSize: '10px', background: 'rgba(245, 158, 11, 0.1)', color: '#d97706', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>COD only</span>
                                )}
                              </div>
                              <span>{offer.code ? `Code ${offer.code}` : "Merchant offer"}</span>
                            </div>
                            {offer.code && (
                              <button type="button" disabled={applied || isApplyingCoupon} onClick={() => applyOfferCode(offer.code)}>
                                {applied ? "Applied" : "Apply"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {availableOffers.length === 0 && onlineSaveAmount <= 0 && (
                        <p className="checkout__pay-empty">No offers available right now.</p>
                      )}
                      <div className="checkout__offers-apply">
                        <input
                          type="text"
                          placeholder="Enter coupon code"
                          value={couponInput}
                          onChange={(e) => {
                            setCouponInput(e.target.value.toUpperCase());
                            setCouponError(null);
                          }}
                          disabled={isApplyingCoupon || appliedCoupon !== null}
                        />
                        {appliedCoupon ? (
                          <button type="button" onClick={handleRemoveCoupon}>Remove</button>
                        ) : (
                          <button type="button" onClick={handleApplyCoupon} disabled={isApplyingCoupon || !couponInput.trim()}>
                            {isApplyingCoupon ? <Loader2 className="animate-spin" size={14} /> : "Apply"}
                          </button>
                        )}
                      </div>
                      {couponError && <p className="checkout__error">{couponError}</p>}
                    </div>
                  </div>
                </div>
              )}

              {giftPickerData?.isOpen && (
                <div className="checkout__offers-overlay" onClick={(e) => { if (e.target === e.currentTarget) setGiftPickerData(null); }}>
                  <div className="checkout__offers-modal" role="dialog" aria-label="Choose your gift item">
                    <div className="checkout__offers-modal-head">
                      <h3>Choose Your Gift Item</h3>
                      <button type="button" onClick={() => setGiftPickerData(null)} aria-label="Close gift selector"><X size={18} /></button>
                    </div>
                    <div style={{ padding: "0 1.25rem 0.75rem" }}>
                      <p style={{ margin: 0, fontSize: "0.85rem", color: "#64748b" }}>
                        Select {giftPickerData.getsQty || 1} item to receive with your offer:
                      </p>
                    </div>
                    <div className="checkout__offers-modal-body" style={{ maxHeight: "60vh", overflowY: "auto", padding: "0 1.25rem 1.25rem" }}>
                      {giftPickerData.products.map((p) => {
                        const isAvailable = p.inStock !== false && (p.stock === undefined || Number(p.stock) > 0);
                        const discountBadge = giftPickerData.getsDiscountType === "free"
                          ? "FREE"
                          : giftPickerData.getsDiscountType === "percentage"
                            ? `${giftPickerData.getsDiscountValue}% OFF`
                            : `₹${giftPickerData.getsDiscountValue} OFF`;
                        return (
                          <div
                            key={p.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "0.875rem",
                              padding: "0.75rem",
                              border: "1px solid #e2e8f0",
                              borderRadius: "8px",
                              marginBottom: "0.625rem",
                              background: isAvailable ? "#fff" : "#f8fafc",
                              opacity: isAvailable ? 1 : 0.7,
                            }}
                          >
                            <img
                              src={p.image || p.images?.[0] || "/placeholder.png"}
                              alt={p.name}
                              style={{ width: "52px", height: "52px", objectFit: "cover", borderRadius: "6px", flexShrink: 0 }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <strong style={{ fontSize: "0.875rem", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {p.name}
                              </strong>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
                                {isAvailable ? (
                                  <>
                                    <span style={{ fontSize: "0.8rem", color: "#16a34a", fontWeight: "700" }}>
                                      {discountBadge}
                                    </span>
                                    <span style={{ fontSize: "0.75rem", color: "#94a3b8", textDecoration: "line-through" }}>
                                      ₹{p.price}
                                    </span>
                                  </>
                                ) : (
                                  <span style={{ fontSize: "0.78rem", color: "#ef4444", fontWeight: "600" }}>
                                    Out of Stock
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!isAvailable}
                              onClick={() => isAvailable && handleSelectGiftProduct(p)}
                              style={{
                                background: isAvailable ? "#0f172a" : "#cbd5e1",
                                color: isAvailable ? "#fff" : "#64748b",
                                border: "none",
                                borderRadius: "6px",
                                padding: "7px 14px",
                                fontSize: "0.8rem",
                                fontWeight: "600",
                                cursor: isAvailable ? "pointer" : "not-allowed",
                                flexShrink: 0,
                              }}
                            >
                              {isAvailable ? "Choose" : "Unavailable"}
                            </button>
                          </div>
                        );
                      })}
                      {giftPickerData.products.length === 0 && (
                        <p className="checkout__pay-empty">No eligible items found.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {isOtpModalOpen && (
            <div className="checkout__otp-modal-overlay" onClick={(e) => {
              if (e.target === e.currentTarget && !otpVerified) {
                setIsOtpModalOpen(false);
                setOtpChannel(null);
              }
            }}>
              <div className="checkout__otp-modal">
                <button className="checkout__otp-modal-close" onClick={() => { setIsOtpModalOpen(false); setOtpChannel(null); setOtpVerified(false); }} type="button">
                  ×
                </button>

                <div className="checkout__otp-modal-badge">
                  <ShieldCheck size={14} /> Security Verification
                </div>

                <h3 className="checkout__otp-modal-title">
                  {otpVerified ? 'Phone Verified' : 'Authorize Your Order'}
                </h3>
                <p className="checkout__otp-modal-desc">
                  {otpVerified
                    ? (error
                      ? 'Your number is verified, but the order could not be placed.'
                      : 'OTP verified. Placing your order…')
                    : otpChannel === 'whatsapp'
                      ? 'We sent a 4-digit code on WhatsApp to '
                      : 'We\'ve sent a 4-digit security code to '}
                  {!otpVerified && (
                    <>
                      <span className="checkout__otp-modal-phone">+91 {phone.slice(0, 5)} {phone.slice(5)}</span>
                      <button
                        type="button"
                        className="checkout__otp-modal-change-phone"
                        onClick={() => { setIsOtpModalOpen(false); setOtpChannel(null); setOtpVerified(false); setStep('identify'); }}
                      >
                        Edit Number
                      </button>
                    </>
                  )}
                </p>

                {otpVerified && !error && (
                  <div className="checkout__otp-verified">
                    <CheckCircle2 size={28} color="#16a34a" />
                    <span>OTP verified successfully</span>
                  </div>
                )}

                {!otpVerified && (
                  <div className="checkout__otp-inputs" style={{ margin: '16px 0 16px' }}>
                    {[0, 1, 2, 3].map((index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          if (el) otpRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={otp[index] || ''}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        onFocus={(e) => e.target.select()}
                        className={`checkout__otp-digit ${error ? 'error' : ''}`}
                      />
                    ))}
                  </div>
                )}

                {error && <span className="checkout__error" style={{ marginBottom: '12px', display: 'block', textAlign: 'center' }}>{error}</span>}

                {!otpVerified && (
                <>
                <div style={{ marginBottom: '12px', textAlign: 'center' }}>
                  <button
                    className="checkout__resend"
                    onClick={() => handleFinalOrderClick(pendingAction || 'COD')}
                    disabled={resendTimer > 0 || isLoading}
                    type="button"
                  >
                    {resendTimer > 0 ? `Resend code in ${resendTimer}s` : 'Resend OTP'}
                  </button>
                </div>

                <button
                  className="checkout__whatsapp-otp-btn"
                  onClick={handleSendWhatsAppOtp}
                  disabled={isLoading}
                  type="button"
                >
                  {isLoading && otpChannel === 'whatsapp' ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                        <path d="M12.05 2.003C6.495 2.003 2 6.477 2 12.004c0 1.766.463 3.42 1.27 4.86L2 22l5.27-1.247A9.96 9.96 0 0 0 12.05 22C17.604 22 22.1 17.526 22.1 12S17.604 2.003 12.05 2.003zm0 18.13a8.13 8.13 0 0 1-4.14-1.134l-.297-.176-3.127.74.745-3.05-.193-.313A8.1 8.1 0 0 1 3.86 12.004c0-4.51 3.68-8.17 8.19-8.17 4.51 0 8.19 3.66 8.19 8.17 0 4.511-3.68 8.129-8.19 8.129z" />
                      </svg>
                      {otpChannel === 'whatsapp' ? 'Resend OTP on WhatsApp' : 'Get OTP on WhatsApp'}
                    </>
                  )}
                </button>
                </>
                )}

                <button
                  className="checkout__send-otp-btn"
                  onClick={otpVerified && error
                    ? () => {
                        setError(null);
                        (async () => {
                          setIsLoading(true);
                          const placed = pendingAction === 'PARTIAL' && onlineGateway
                            ? await handleInitiateOnlinePayment(onlineGateway, { partial: true })
                            : pendingAction && pendingAction !== 'COD' && pendingAction !== 'PARTIAL'
                            ? await handleInitiateOnlinePayment(pendingAction)
                            : await handleCreateCodOrder();
                          if (placed) setIsOtpModalOpen(false);
                          setIsLoading(false);
                        })();
                      }
                    : handleFinalOtpVerify}
                  disabled={isLoading || (!otpVerified && otp.join('').length !== 4) || (otpVerified && !error)}
                  type="button"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  {isLoading ? (
                    <><Loader2 className="animate-spin" size={18} /> {otpVerified ? 'PLACING ORDER…' : 'VERIFYING…'}</>
                  ) : otpVerified && error ? (
                    'TRY AGAIN'
                  ) : otpVerified ? (
                    <><Loader2 className="animate-spin" size={18} /> PLACING ORDER…</>
                  ) : (
                    pendingAction && pendingAction !== 'COD' ? 'VERIFY & PAY NOW' : 'VERIFY & PLACE ORDER'
                  )}
                </button>

                <div className="checkout__powered-by-wrapper" style={{ marginTop: '16px' }}>
                  <div className="checkout__powered-by">
                    <span className="checkout__powered-by-text">Powered by</span>
                    <img src="/evoc-logo.png" alt="EvocLabs" className="checkout__evoc-logo" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className={`checkout__summary ${isSummaryOpen ? 'open' : ''}`}>
          {step === 'identify' ? (
            <div
              className="checkout__summary-header"
              role="button"
              tabIndex={0}
              aria-expanded={isSummaryOpen}
              onClick={() => setIsSummaryOpen(!isSummaryOpen)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsSummaryOpen(!isSummaryOpen);
                }
              }}
            >
              <span className="checkout__bag-thumb">
                {bagImage ? <img src={bagImage} alt="" /> : <ShoppingBag size={20} />}
              </span>
              <div className="checkout__bag-copy">
                <h2 className="checkout__summary-title">Order Summary</h2>
                {bagSavings > 0 && (
                  <span className="checkout__bag-saved">
                    <strong>₹{bagSavings.toLocaleString('en-IN')}</strong> saved
                  </span>
                )}
              </div>
              <div className="checkout__summary-toggle">
                <span className="checkout__bag-pricing">
                  <span className="checkout__bag-count">{bagItemCount} item{bagItemCount === 1 ? '' : 's'}</span>
                  <span className="checkout__bag-prices">
                    {bagSavings > 0 && <s>₹{(payableTotal + bagSavings).toLocaleString('en-IN')}</s>}
                    <span className="checkout__summary-toggle-price">₹{payableTotal.toLocaleString('en-IN')}</span>
                  </span>
                </span>
                <span className="checkout__bag-chevron">
                  <ChevronDown size={16} className="checkout__summary-toggle-icon" />
                </span>
              </div>
            </div>
          ) : (
            <div className="checkout__summary-header" onClick={() => setIsSummaryOpen(!isSummaryOpen)}>
              <h2 className="checkout__summary-title">Bag</h2>
              <div className="checkout__summary-toggle">
                <span className="checkout__summary-toggle-price">₹{((orderSummary?.subtotal ?? subtotal) + ((orderSummary?.paymentMethod === 'COD' || paymentMethod === 'COD' || orderSummary?.paymentMethod === 'PARTIAL' || paymentMethod === 'PARTIAL') ? codFee : 0) + effectiveShippingFee - (orderSummary?.discountAmount ?? displayDiscountTotal)).toLocaleString('en-IN')}</span>
                <ChevronDown size={20} className="checkout__summary-toggle-icon" />
              </div>
            </div>
          )}

          <div className="checkout__summary-content-wrapper">
            <div className="checkout__summary-content">
              <div className="checkout__summary-items">
                {(orderSummary?.items || cartItems).map((item) => (
                  <div key={`${item.id}-${item.variantId || JSON.stringify(item.variants || {})}-${Boolean(item.isUpsell)}`} className="checkout__summary-item">
                    <div className="checkout__summary-item-image-wrapper">
                      <img src={item.images?.[0] || 'https://via.placeholder.com/60'} alt={item.name} />
                    </div>
                    <div className="checkout__summary-item-info">
                      <span className="checkout__summary-item-name">
                        {item.name}
                        {(item.isFreeGift || item.id === appliedGiftItem?.id) && (
                          <span style={{ marginLeft: "8px", background: "#dcfce7", color: "#15803d", fontSize: "0.72rem", padding: "2px 7px", borderRadius: "4px", fontWeight: "600" }}>Free Gift</span>
                        )}
                      </span>
                      {item.variants && Object.keys(item.variants).length > 0 && (
                        <span className="checkout__summary-item-variant">
                          {Object.entries(item.variants).map(([k, v]) => `${k}: ${v}`).join(', ')}
                        </span>
                      )}
                      {item.type === 'BUNDLE' && item.items && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px', lineHeight: '1.3' }}>
                          {item.items.map((i: any) => (
                            <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <span style={{ color: '#94a3b8' }}>•</span>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' }}>
                                {i.name}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <span className="checkout__summary-item-pricing">
                        {item.quantity} x ₹{item.price.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Coupon / Discount Input */}
              {step !== 'success' && (
                <div className="checkout__coupon-section">
                  <div className="checkout__coupon-input-wrapper">
                    <input
                      type="text"
                      placeholder="Discount Code"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        setCouponError(null);
                      }}
                      disabled={isApplyingCoupon || appliedCoupon !== null}
                      className={`checkout__coupon-input ${couponError ? 'error' : ''}`}
                    />
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        className="checkout__coupon-btn checkout__coupon-btn--remove"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={isApplyingCoupon || !couponInput.trim()}
                        className="checkout__coupon-btn"
                      >
                        {isApplyingCoupon ? <Loader2 className="animate-spin" size={16} /> : 'Apply'}
                      </button>
                    )}
                  </div>
                  {couponError && <p className="checkout__coupon-error">{couponError}</p>}
                  {appliedCoupon && (
                    <p className="checkout__coupon-success">
                      🎉 Code <strong>{appliedCoupon.code}</strong> applied! You saved ₹{discountAmount.toLocaleString('en-IN')}
                    </p>
                  )}
                </div>
              )}

              <div className="checkout__summary-rows">
                <div className="checkout__summary-row"><span>Subtotal</span><span>₹{(orderSummary?.subtotal ?? displaySubtotal).toLocaleString('en-IN')}</span></div>
                {(orderSummary?.discountAmount ?? displayDiscountTotal) > 0 && (() => {
                  const shownDiscount = orderSummary?.discountAmount ?? displayDiscountTotal;
                  return (
                    <div className="checkout__summary-row checkout__summary-row--green">
                      <span>Discount {(orderSummary?.couponCode ?? appliedCoupon?.code) && `(${(orderSummary?.couponCode ?? appliedCoupon?.code)})`}</span>
                      <span>-₹{shownDiscount.toLocaleString('en-IN', { minimumFractionDigits: shownDiscount % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}</span>
                    </div>
                  );
                })()}
                {(orderSummary?.paymentMethod === 'COD' || paymentMethod === 'COD' || orderSummary?.paymentMethod === 'PARTIAL' || paymentUi === 'partial') && codFee > 0 && <div className="checkout__summary-row"><span>COD Fee</span><span>₹{codFee}</span></div>}
                {(orderSummary?.paymentMethod === 'PARTIAL' || paymentUi === 'partial') && (orderSummary?.prepaidAmount || partialSplit) && (
                  <>
                    <div className="checkout__summary-row"><span>Pay online now</span><span>₹{(orderSummary?.prepaidAmount ?? partialSplit?.prepaidAmount ?? 0).toLocaleString('en-IN')}</span></div>
                    <div className="checkout__summary-row"><span>Pay on delivery</span><span>₹{(orderSummary?.codDue ?? partialSplit?.codDue ?? 0).toLocaleString('en-IN')}</span></div>
                  </>
                )}
                {(orderSummary?.shippingFee !== undefined ? orderSummary.shippingFee : effectiveShippingFee) > 0 ? (
                  <div className="checkout__summary-row">
                    <span>{orderSummary?.shippingLabel || shippingConfig.shippingLabel || 'Shipment Fee'}</span>
                    <span>₹{orderSummary?.shippingFee !== undefined ? orderSummary.shippingFee : effectiveShippingFee}</span>
                  </div>
                ) : (
                  <div className="checkout__summary-row checkout__summary-row--green"><span>Shipping</span><span>FREE</span></div>
                )}
              </div>

              {/* Free Shipping Banner */}
              {(orderSummary?.shippingFee !== undefined ? orderSummary.shippingFee : effectiveShippingFee) === 0 && (
                <div className="checkout__free-shipping-banner">
                  <Truck size={16} className="checkout__free-shipping-icon" />
                  <span>Yay! You get FREE shipping 🥳</span>
                </div>
              )}

              <div className="checkout__summary-divider" />
              <div className="checkout__summary-row checkout__summary-row--total">
                <span>Total</span>
                <span className="checkout__summary-total-price">
                  {(() => {
                    const shownTotal = orderSummary?.total !== undefined
                      ? orderSummary.total
                      : Math.max(
                          0,
                          (orderSummary?.subtotal ?? displaySubtotal) +
                            ((orderSummary?.paymentMethod === 'COD' ||
                            paymentMethod === 'COD' ||
                            orderSummary?.paymentMethod === 'PARTIAL' ||
                            paymentMethod === 'PARTIAL')
                              ? codFee
                              : 0) +
                            effectiveShippingFee -
                            (orderSummary?.discountAmount ?? displayDiscountTotal)
                        );
                    return `₹${shownTotal.toLocaleString('en-IN', { minimumFractionDigits: shownTotal % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}`;
                  })()}
                </span>
              </div>

              <div className="checkout__summary-badges">
                <div className="checkout__summary-badge">
                  <Lock size={14} />
                  <span>Secure Payment</span>
                </div>
                <div className="checkout__summary-badge-divider" />
                <div className="checkout__summary-badge">
                  <ShieldCheck size={14} />
                  <span>100% Authentic</span>
                </div>
                <div className="checkout__summary-badge-divider" />
                <div className="checkout__summary-badge">
                  <RefreshCw size={14} />
                  <span>Easy Returns</span>
                </div>
              </div>

              <div className="checkout__powered-by-wrapper">
                <div className="checkout__powered-by">
                  <span>Powered by</span>
                  <img src="/evoc-logo.png" alt="EvocLabs" className="checkout__evoc-logo" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
