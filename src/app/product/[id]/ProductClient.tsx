"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  Star,
  Heart,
  ShoppingBag,
  Clock,
  Users,
  TrendingUp,
} from "lucide-react";
import { useCart } from "@/components/CartProvider";
import { useWishlist } from "@/components/WishlistProvider";
import ProductCard from "@/components/ProductCard";
import TestimonialsSection from "@/components/TestimonialsSection";
import SpecialOffersCard from "@/components/SpecialOffersCard";
import ReelsSection from "@/components/ReelsSection";
import { trackViewContent } from "@/lib/pixel";
import { isVideoUrl, videoMimeType } from "@/lib/media-type";
import { availableStock, isOutOfStock, isVariantUnavailable } from "@/lib/stock";
import { resolveMediaUrl } from "@/lib/media";
import ColoredBadgeIcon from "@/components/ColoredBadgeIcon";
import type { TestimonialSection } from "@/lib/api";
import VariantCardScroller from "./VariantCardScroller";
import ProductReviews from "./ProductReviews";
import "./product.css";

const pad = (num: number) => String(num).padStart(2, "0");

const IGNORED_OPTION_KEYS = [
  "isActive",
  "compareAtPrice",
  "status",
  "sku",
  "price",
  "stock",
  "id",
  "name",
  "images",
];

function parseVariantOptions(variant: any): Record<string, unknown> {
  const raw = variant?.options;
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function extractImageUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: unknown) => {
      if (typeof item === "string") return resolveMediaUrl(item.trim());
      if (item && typeof item === "object") {
        const url = (item as { url?: unknown; src?: unknown }).url
          ?? (item as { url?: unknown; src?: unknown }).src;
        return typeof url === "string" ? resolveMediaUrl(url.trim()) : "";
      }
      return "";
    })
    .filter(Boolean);
}

function collectOptionTypeKeys(variants: any[] | undefined): string[] {
  const keys: string[] = [];
  for (const variant of variants || []) {
    const options = parseVariantOptions(variant);
    for (const key of Object.keys(options)) {
      if (IGNORED_OPTION_KEYS.includes(key)) continue;
      if (typeof options[key] !== "string") continue;
      if (!keys.includes(key)) keys.push(key);
    }
  }
  return keys.sort((a, b) => {
    const rank = (key: string) => (/color|colour/i.test(key) ? 0 : /size/i.test(key) ? 1 : 2);
    return rank(a) - rank(b);
  });
}

function isImageOptionType(key: string) {
  return /color|colour/i.test(key);
}

function isRequiredOptionType(key: string) {
  return /color|colour/i.test(key) || /size/i.test(key);
}

function getVariantImages(variant: any): string[] {
  const options = parseVariantOptions(variant);
  const fromVariant = extractImageUrls(variant?.images);
  if (fromVariant.length) return fromVariant;
  return extractImageUrls(options.images);
}

const decodeAndFormatHtml = (content: string) => {
  if (!content) return "";
  let formatted = content;
  if (formatted.includes("&lt;") && formatted.includes("&gt;")) {
    formatted = formatted
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
  }
  if (formatted.includes("<")) {
    return formatted;
  }
  return formatted.replace(/\n/g, "<br/>");
};

interface ProductClientProps {
  product: any;
  productPageSettings?: Record<string, any>;
  relatedProducts: any[];
  testimonials: TestimonialSection | null;
  reelsSection?: {
    enabled?: boolean;
    displayType?: "carousel" | "grid" | "stories" | "pop" | "sales-page" | "ugc" | "shop-carousel";
    heading?: string;
    eyebrow?: string;
    textColor?: string;
    accentColor?: string;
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
  subdomain?: string;
  codEnabled?: boolean;
  globalBadges?: { icon?: string; text?: string; color?: string }[] | null;
}

function SaleCountdown() {
  const [saleTime, setSaleTime] = useState({ hours: 0, minutes: 0, seconds: 0 });
  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const currentHour = now.getHours();
      const targetHour = currentHour < 12 ? 12 : 24;
      const targetDate = new Date(now);
      targetDate.setHours(targetHour, 0, 0, 0);

      const diffMs = targetDate.getTime() - now.getTime();
      const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));

      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      setSaleTime({ hours, minutes, seconds });
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, []);

  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span>
      {pad(saleTime.hours)}H:{pad(saleTime.minutes)}M:{pad(saleTime.seconds)}S
    </span>
  );
}

export default function ProductClient({
  product,
  productPageSettings = {},
  relatedProducts,
  testimonials,
  reelsSection,
  subdomain,
  globalBadges,
}: ProductClientProps) {
  const [pageSettings, setPageSettings] = useState<Record<string, any>>(productPageSettings);
  useEffect(() => {
    const handleEditorMessage = (event: MessageEvent) => {
      if (event.data?.type === "ORBIT_CUSTOMIZATION_UPDATE") {
        const data = event.data.data || {};
        const nextSettings = { ...data.homePageConfig?.productPageSettings, ...data.homePageConfig?.productPageOverrides?.[product.id] };
        setPageSettings(nextSettings);
        const related = document.querySelector<HTMLElement>('[data-orbit-section-id="related-products"]');
        if (related) {
          related.hidden = nextSettings.showRelatedProducts === false;
          related.classList.remove("product-related--grid", "product-related--carousel");
          related.classList.add(`product-related--${nextSettings.relatedLayout || "grid"}`);
          const heading = related.querySelector("h2");
          if (heading) heading.textContent = nextSettings.relatedHeading || "YOU MAY ALSO LIKE";
          const grid = related.querySelector<HTMLElement>(".product-related__grid");
          if (grid) {
            grid.style.setProperty("--related-columns", String(nextSettings.relatedColumns || 4));
            grid.style.setProperty("--related-image-fit", nextSettings.relatedImageFit || "cover");
          }
        }
      }
      if (event.data?.type === "ORBIT_SCROLL_TO_SECTION") {
        if (event.data.sectionId === "product-description") setActiveTab("description");
        if (event.data.sectionId === "product-reviews") setActiveTab("reviews");
        if (event.data.sectionId === "product-shipping") setActiveTab("shipping");
        window.setTimeout(() => {
          const target = document.querySelector(`[data-orbit-section-id="${event.data.sectionId}"]`);
          target?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    };
    window.addEventListener("message", handleEditorMessage);
    return () => window.removeEventListener("message", handleEditorMessage);
  }, [product.id]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("isEditor") === "true") sessionStorage.setItem("orbitEditorPreview", "true");
    if (sessionStorage.getItem("orbitEditorPreview") !== "true") return;
    window.parent.postMessage({ type: "ORBIT_EDITOR_PRODUCT_PAGE", productId: product.id }, "*");
    const selectSection = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      // Keep actual storefront controls interactive inside the editor iframe.
      // Section selection should only capture clicks on the surrounding content.
      if (target.closest("button, a, input, textarea, select, label, summary, [role='button'], [role='radio'], [contenteditable='true']")) return;
      const section = target.closest<HTMLElement>("[data-orbit-section-id]");
      if (!section) return;
      event.preventDefault();
      event.stopPropagation();
      window.parent.postMessage({ type: "ORBIT_SECTION_CLICK", sectionId: section.dataset.orbitSectionId }, "*");
    };
    document.addEventListener("click", selectSection, true);
    return () => document.removeEventListener("click", selectSection, true);
  }, []);
  // Safely normalize customFields (handles JSON string from Prisma / API / DB)
  const customFields: Record<string, any> = (() => {
    const raw = product?.customFields;
    if (!raw) return {};
    if (typeof raw === "object") return raw;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw);
      } catch (e) {
        console.error("Failed to parse customFields in ProductClient:", e);
      }
    }
    return {};
  })();
  const showReelsSection = Boolean(
    customFields.showReelsSection ?? true
  );
  const showFloatingReel = Boolean(
    customFields.showFloatingReel ?? false
  );
  const [coupons, setCoupons] = useState<any[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const subQuery = subdomain ? `?subdomain=${encodeURIComponent(subdomain)}` : "";
        const res = await fetch(`/api/storefront/public/coupons${subQuery}`);
        if (res.ok) {
          const json = await res.json();
          if (!cancelled) {
            setCoupons(json.data || json.coupons || []);
          }
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [subdomain]);

  const specifications: Array<{ key: string; value: string }> = (() => {
    const raw = customFields.specifications || product.specifications;
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.filter(
        (s: any) =>
          s && (String(s.key || "").trim() || String(s.value || "").trim()),
      );
    }
    if (typeof raw === "object") {
      return Object.entries(raw).map(([key, value]) => ({
        key,
        value: String(value),
      }));
    }
    return [];
  })();
  const descriptionBlocks: Array<{ id: string; type: string; title: string; enabled?: boolean; content?: string; imageUrl?: string; imageAlt?: string; items?: Array<{ id?: string; question: string; answer: string }> }> = (() => {
    const raw = pageSettings.descriptionBlocksOverride;
    let parsed = raw;
    if (typeof raw === "string") {
      try { parsed = JSON.parse(raw); } catch { return []; }
    }
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((block: any) => block && typeof block === "object" && ["ingredients", "how-to", "faq", "custom"].includes(block.type) && String(block.title || "").trim()).map((block: any, index: number) => ({
      id: String(block.id || `product-content-${index}`),
      type: block.type,
      title: String(block.title).trim(),
      enabled: block.enabled !== false,
      content: typeof block.content === "string" ? block.content : "",
      imageUrl: typeof block.imageUrl === "string" && (/^https?:\/\//i.test(block.imageUrl.trim()) || /^\/(?!\/)/.test(block.imageUrl.trim())) ? block.imageUrl.trim() : "",
      imageAlt: typeof block.imageAlt === "string" ? block.imageAlt.trim() : "",
      items: Array.isArray(block.items) ? block.items.filter((item: any) => item && String(item.question || "").trim() && String(item.answer || "").trim()).map((item: any, itemIndex: number) => ({ id: String(item.id || `${index}-${itemIndex}`), question: String(item.question).trim(), answer: String(item.answer).trim() })) : [],
    })).filter((block: any) => block.enabled && (block.type === "faq" ? block.items.length > 0 : Boolean(block.content.trim() || (block.type === "ingredients" && block.imageUrl))));
  })();

  const isBestseller = Boolean(
    customFields.showBestsellerBadge ?? product.isBestSeller
  );
  const isFastSelling = Boolean(
    customFields.showFastSellingBadge ??
      customFields.isFastSelling
  );
  const recentSalesCount =
    customFields.recentSalesCount || product.recentSalesCount;
  const { addToCart, setIsCartOpen } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const liked = isInWishlist(product.id);
  const [addedToCart, setAddedToCart] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<any>(null);
  const [pickedOptions, setPickedOptions] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState("description");
  useEffect(() => {
    if (activeTab === "description" && pageSettings.showDescription === false && (pageSettings.showReviews !== false || pageSettings.showShipping !== false)) setActiveTab(pageSettings.showReviews !== false ? "reviews" : "shipping");
    if (activeTab === "reviews" && pageSettings.showReviews === false && (pageSettings.showDescription !== false || pageSettings.showShipping !== false)) setActiveTab(pageSettings.showDescription !== false ? "description" : "shipping");
    if (activeTab === "shipping" && pageSettings.showShipping === false && (pageSettings.showDescription !== false || pageSettings.showReviews !== false)) setActiveTab(pageSettings.showDescription !== false ? "description" : "reviews");
  }, [activeTab, pageSettings.showDescription, pageSettings.showReviews, pageSettings.showShipping]);
  const [imageLoading, setImageLoading] = useState(true);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    // Always scroll to top when product page loads / product changes
    try { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); } catch {}
    setSelectedVariant(null);
    setPickedOptions({});
    if (product) {
      trackViewContent(product.name, product.id, Number(product.price));
    }
  }, [product]);

  const displayPrice = selectedVariant
    ? Number(selectedVariant.price)
    : Number(product.price);

  const selectedOptions = parseVariantOptions(selectedVariant);
  const originalPrice =
    selectedOptions.compareAtPrice !== undefined &&
    selectedOptions.compareAtPrice !== null
      ? Number(selectedOptions.compareAtPrice)
      : product.compareAtPrice
        ? Number(product.compareAtPrice)
        : null;

  const discount =
    originalPrice && displayPrice && originalPrice > displayPrice
      ? Math.round(((originalPrice - displayPrice) / originalPrice) * 100)
      : 0;

  const customOptionKeys = collectOptionTypeKeys(product.variants);
  const requiredTypeKeys = customOptionKeys.filter(isRequiredOptionType);
  const hasCombinedVariants = requiredTypeKeys.length > 1 && product.variants.some(
    (variant: any) => requiredTypeKeys.every(
      (key) => typeof parseVariantOptions(variant)[key] === "string",
    ),
  );

  const getOptionValues = (key: string) => [
    ...new Set<string>(
      product.variants
        .map((v: any) => parseVariantOptions(v)[key])
        .filter((value: unknown) => typeof value === "string" && value.trim()),
    ),
  ];

  const getVariantForOption = (key: string, value: string) => {
    const matches = product.variants.filter(
      (variant: any) => parseVariantOptions(variant)[key] === value,
    );
    return matches.find((variant: any) => !isVariantUnavailable(variant)) || matches[0];
  };

  const getVariantMatchingOptions = (selection: Record<string, string>) => {
    const selected = Object.entries(selection);
    if (!selected.length) return null;
    const matches = product.variants.filter((variant: any) =>
      selected.every(([key, value]) => parseVariantOptions(variant)[key] === value),
    );
    return matches.find((variant: any) => !isVariantUnavailable(variant)) || matches[0] || null;
  };

  const galleryImages: string[] = useMemo(() => {
    const defaults = extractImageUrls(product.images);
    const order = Array.isArray(pageSettings.galleryMediaOrder) ? pageSettings.galleryMediaOrder : [];
    const allDefaults = Array.from(new Set([...defaults, ...order.filter((url: unknown) => typeof url === "string")])) as string[];
    const orderedDefaults = [...allDefaults].sort((a, b) => {
      const aIndex = order.indexOf(a);
      const bIndex = order.indexOf(b);
      return (aIndex < 0 ? allDefaults.length : aIndex) - (bIndex < 0 ? allDefaults.length : bIndex);
    });
    const fromSelected = selectedVariant ? getVariantImages(selectedVariant) : [];
    if (fromSelected.length) return fromSelected;
    const colorKey = customOptionKeys.find((key) => isImageOptionType(key));
    const colorValue = colorKey ? pickedOptions[colorKey] : "";
    const colorVariant = colorKey && colorValue ? getVariantForOption(colorKey, colorValue) : null;
    const fromColor = colorVariant ? getVariantImages(colorVariant) : [];
    return fromColor.length ? fromColor : orderedDefaults;
  }, [selectedVariant, product.images, product.variants, customOptionKeys, pickedOptions, pageSettings.galleryMediaOrder]);

  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      setImageLoading(false);
      return;
    }
    setImageLoading(true);
  }, [selectedVariant?.id, selectedImageIndex, galleryImages[0]]);

  // An option value (e.g. size "M") is unavailable when no in-stock variant
  // matches it together with the other options already picked, or when one of
  // those other picked options (e.g. the chosen colour) is itself out of stock.
  const isOptionValueUnavailable = (
    key: string,
    value: string,
    selection: Record<string, string> = pickedOptions,
  ) => {
    const others = Object.entries(selection).filter(([otherKey]) => otherKey !== key);
    const otherPickedUnavailable = others.some(([otherKey, otherValue]) => {
      const otherVariant = getVariantForOption(otherKey, otherValue);
      return !otherVariant || isVariantUnavailable(otherVariant);
    });
    if (otherPickedUnavailable) return true;
    const matches = product.variants.filter((variant: any) => {
      const options = parseVariantOptions(variant);
      if (options[key] !== value) return false;
      return others.every(
        ([otherKey, otherValue]) => options[otherKey] === undefined || options[otherKey] === otherValue,
      );
    });
    return !matches.some((variant: any) => !isVariantUnavailable(variant));
  };

  const handleOptionChange = (key: string, value: string) => {
    const next = { ...pickedOptions };
    if (pickedOptions[key] === value) {
      delete next[key];
    } else {
      next[key] = value;
    }
    // Drop other picks (e.g. a size) that are no longer available with this choice.
    for (const otherKey of Object.keys(next)) {
      if (otherKey !== key && !isImageOptionType(otherKey) && isOptionValueUnavailable(otherKey, next[otherKey], next)) {
        delete next[otherKey];
      }
    }
    setPickedOptions(next);

    const match = getVariantMatchingOptions(next);
    if (match) {
      setSelectedVariant(match);
      return;
    }

    const leftover = Object.entries(next);
    if (!leftover.length || hasCombinedVariants) {
      setSelectedVariant(null);
      return;
    }
    const fallbackKey = customOptionKeys.find(
      (optionKey) => isImageOptionType(optionKey) && next[optionKey],
    ) || customOptionKeys.find((optionKey) => next[optionKey]) || leftover[0][0];
    setSelectedVariant(getVariantForOption(fallbackKey, next[fallbackKey]) || null);
  };

  const renderVariantCard = (
    variant: any,
    label: string,
    selected: boolean,
    onSelect: () => void,
  ) => {
    const image = getVariantImages(variant)[0] || extractImageUrls(product.images)[0];
    const price = Number(variant?.price ?? product.price);
    const compareAtPrice = Number(
      parseVariantOptions(variant).compareAtPrice ?? product.compareAtPrice ?? 0,
    );
    const showCompareAtPrice = compareAtPrice > price;
    const unavailable = isVariantUnavailable(variant);

    return (
      <button
        key={variant?.id || label}
        type="button"
        className={`product-page__variant-card ${selected ? "active" : ""} ${unavailable ? "is-unavailable" : ""}`}
        disabled={unavailable}
        aria-disabled={unavailable}
        onClick={onSelect}
        aria-pressed={selected}
        title={unavailable ? `${label} is out of stock` : label}
      >
        <span className="product-page__variant-card-image">
          {image ? <img src={image} alt="" loading="lazy" /> : <span>{label.slice(0, 1)}</span>}
        </span>
        <span className="product-page__variant-card-name">{label}</span>
        <span className="product-page__variant-card-price">₹{price.toLocaleString("en-IN")}</span>
        {showCompareAtPrice && (
          <span className="product-page__variant-card-original-price">
            ₹{compareAtPrice.toLocaleString("en-IN")}
          </span>
        )}
      </button>
    );
  };

  const isSizeVariant =
    product.variants?.every((v: any) =>
      /^(xs|s|m|l|xl|xxl|xxxl|2xl|3xl|4xl)$/i.test(v.name.trim()),
    ) ?? false;
  const optionLabel = isSizeVariant ? "Size" : "Option";
  const variantSelection: Record<string, string> = customOptionKeys.length > 0
    ? Object.fromEntries(customOptionKeys
        .filter((key) => pickedOptions[key])
        .map((key) => [key.charAt(0).toUpperCase() + key.slice(1), pickedOptions[key]]))
    : selectedVariant ? { [optionLabel]: selectedVariant.name } : {};

  const matchingVariant = getVariantMatchingOptions(pickedOptions);
  const pickedVariants = customOptionKeys
    .map((key) => {
      const value = pickedOptions[key];
      return value ? getVariantForOption(key, value) : null;
    })
    .filter(Boolean);
  const pickedOutOfStock = !hasCombinedVariants && pickedVariants.some(
    (variant: any) => isVariantUnavailable(variant),
  );
  const stockLeft = pickedOutOfStock ? 0 : availableStock(product, selectedVariant);
  const lowStock = stockLeft > 0 && stockLeft < 100;
  const [previewBadges, setPreviewBadges] = useState<
    { icon?: string; text?: string; color?: string }[] | null
  >(null);
  useEffect(() => {
    const onPreview = (event: MessageEvent) => {
      if (event.data?.type !== "ORBIT_CUSTOMIZATION_UPDATE") return;
      const home = event.data.data?.homePageConfig;
      if (!home || !Object.prototype.hasOwnProperty.call(home, "productPageBadge")) return;
      const raw = home.productPageBadge;
      setPreviewBadges(Array.isArray(raw) ? raw : raw ? [raw] : []);
    };
    window.addEventListener("message", onPreview);
    return () => window.removeEventListener("message", onPreview);
  }, []);
  const pageBadges = (Array.isArray(pageSettings.trustBadges) ? pageSettings.trustBadges : previewBadges ?? (Array.isArray(globalBadges) ? globalBadges : []))
    .map((badge) => ({
      icon: resolveMediaUrl(typeof badge?.icon === "string" ? badge.icon : ""),
      text: String(badge?.text || "").trim(),
      color: /^#[0-9a-fA-F]{6}$/.test(String(badge?.color || "")) ? String(badge.color) : "#1b4d3e",
    }))
    .filter((badge) => badge.text || badge.icon)
    .slice(0, 6);
  const storeLinks = (Array.isArray(customFields.storeLinks) ? customFields.storeLinks : [])
    .map((item: any) => {
      let rawUrl = typeof item?.url === "string" ? item.url.trim() : "";
      if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
        rawUrl = `https://${rawUrl}`;
      }
      let url = "";
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") url = parsed.toString();
      } catch {
        url = "";
      }
      return {
        icon: resolveMediaUrl(typeof item?.icon === "string" ? item.icon : ""),
        url,
        label: typeof item?.label === "string" ? item.label.trim() : "",
      };
    })
    .filter((item: { url: string; icon: string; label: string }) => Boolean(item.url || item.icon || item.label))
    .slice(0, 6);
  const outOfStock = Boolean(selectedVariant) && (pickedOutOfStock || isOutOfStock(product, selectedVariant));
  const missingRequiredKeys = requiredTypeKeys.filter((key) => !pickedOptions[key]);
  const needsRequiredTypes = missingRequiredKeys.length > 0;
  const invalidCombination = hasCombinedVariants && !needsRequiredTypes && !matchingVariant;
  const needsVariant =
    Boolean(product.variants?.length) &&
    (needsRequiredTypes || invalidCombination || (requiredTypeKeys.length === 0 && !selectedVariant));
  const purchaseBlocked = outOfStock || needsVariant;
  const variantPrompt = (() => {
    if (!needsVariant) return "";
    if (invalidCombination) return "Selected color and size combination is unavailable";
    const missingColor = missingRequiredKeys.some(isImageOptionType);
    const missingSize = missingRequiredKeys.some((key) => /size/i.test(key));
    if (missingColor && missingSize) return "Select color and size";
    if (missingColor) return "Select a color";
    if (missingSize) return "Select a size";
    return "Select a variant";
  })();

  useEffect(() => {
    if (outOfStock) {
      setQuantity(1);
      return;
    }
    setQuantity((prev) => Math.min(prev, Math.max(1, stockLeft)));
  }, [outOfStock, stockLeft]);

  const handleAddToCart = () => {
    if (purchaseBlocked) return;

    addToCart(
      {
        id: product.id,
        name: product.name,
        price: displayPrice,
        compareAtPrice: originalPrice || undefined,
        images: galleryImages.length ? galleryImages : product.images,
        variantId: selectedVariant?.id,
      },
      quantity,
      variantSelection,
    );
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2000);
  };

  const handleBuyNow = () => {
    if (purchaseBlocked) return;

    const buyNowItem = {
      id: product.id,
      name: product.name,
      price: displayPrice,
      compareAtPrice: originalPrice || undefined,
      images: galleryImages.length ? galleryImages : product.images,
      variantId: selectedVariant?.id,
      quantity,
      variants: variantSelection,
    };

    sessionStorage.setItem("buyNowItem", JSON.stringify(buyNowItem));
    setIsCartOpen(false);
    
    // Redirect with buyNow parameter
    setTimeout(() => {
      window.location.href = "/checkout?buyNow=true";
    }, 100);
  };

  const renderStars = (rating: number) => {
    const finalRating = rating || 4.5;
    return (
      <>
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <defs>
            <linearGradient
              id="star-half-gold"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <stop offset="50%" stopColor="#FFC107" />
              <stop offset="50%" stopColor="transparent" />
            </linearGradient>
          </defs>
        </svg>
        {[...Array(5)].map((_, i) => {
          const isFull = i < Math.floor(finalRating);
          const isHalf =
            !isFull && i === Math.floor(finalRating) && finalRating % 1 >= 0.5;
          const fillValue = isFull
            ? "#FFC107"
            : isHalf
              ? "url(#star-half-gold)"
              : "none";
          return (
            <Star
              key={i}
              size={14}
              fill={fillValue}
              stroke="#FFC107"
              strokeWidth={1.5}
            />
          );
        })}
      </>
    );
  };

  useEffect(() => {
    setSelectedImageIndex(0);
  }, [selectedVariant?.id]);

  // Auto-play slideshow loop
  useEffect(() => {
    if (!galleryImages || galleryImages.length <= 1) return;
    if (isVideoUrl(galleryImages[selectedImageIndex])) return;
    const timer = setInterval(() => {
      setSelectedImageIndex((prev) => (prev + 1) % galleryImages.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [galleryImages, selectedImageIndex]);

  return (
    <>
      {pageSettings.showRelatedProducts === false && <style>{'[data-orbit-section-id="related-products"] { display: none !important; }'}</style>}
      <section className={`product-page${relatedProducts?.length ? " product-page--has-related" : ""}`} data-orbit-section-type="productInformation" style={{
        "--product-title-color": pageSettings.titleColor || undefined,
        "--product-title-size": pageSettings.titleSize ? `${pageSettings.titleSize}px` : undefined,
        "--product-price-color": pageSettings.priceColor || undefined,
        "--product-button-color": pageSettings.buttonColor || undefined,
        "--product-heading-color": pageSettings.sectionHeadingColor || undefined,
        "--product-heading-size": pageSettings.sectionHeadingSize ? `${pageSettings.sectionHeadingSize}px` : undefined,
        "--product-image-fit": pageSettings.imageFit || undefined,
        "--product-title-weight": pageSettings.titleWeight || undefined,
        "--product-title-align": pageSettings.titleAlign || undefined,
        "--product-original-price-color": pageSettings.originalPriceColor || undefined,
        "--product-discount-color": pageSettings.discountColor || undefined,
        "--product-sale-timer-color": pageSettings.saleTimerColor || undefined,
        "--product-recent-sales-color": pageSettings.recentSalesColor || undefined,
        "--product-tab-active": pageSettings.tabActiveColor || undefined,
        "--product-tab-divider": pageSettings.tabDividerColor || undefined,
        "--product-description-bg": pageSettings.descriptionBackground || undefined,
        "--product-description-border": pageSettings.descriptionBorderColor || undefined,
        "--product-description-text": pageSettings.descriptionTextColor || undefined,
        "--product-benefits-bg": pageSettings.benefitsBackground || undefined,
        "--product-benefits-border": pageSettings.benefitsBorderColor || undefined,
        "--product-benefits-text": pageSettings.benefitsTextColor || undefined,
        "--product-shipping-bg": pageSettings.shippingBackground || undefined,
        "--product-shipping-text": pageSettings.shippingTextColor || undefined,
        "--product-shipping-icon": pageSettings.shippingIconColor || undefined,
        "--product-button-text": pageSettings.buttonTextColor || undefined,
        "--product-button-radius": pageSettings.buttonRadius !== undefined ? `${pageSettings.buttonRadius}px` : undefined,
        "--product-gallery-radius": pageSettings.galleryRadius !== undefined ? `${pageSettings.galleryRadius}px` : undefined,
        "--product-price-layout": pageSettings.priceLayout || undefined,
        "--product-spec-divider": pageSettings.specDividerColor || undefined,
        "--product-reel-aspect": pageSettings.reelsAspect || undefined,
        "--product-reel-radius": pageSettings.reelsRadius !== undefined ? `${pageSettings.reelsRadius}px` : undefined,
      } as React.CSSProperties}>
        <div className="product-page__container">
          <div className={`product-page__gallery product-page__gallery--${pageSettings.galleryLayout || "thumbs-left"}`} data-orbit-section-id="product-gallery">
            {galleryImages.length > 1 && (
              <div className="product-page__thumbnails">
                {galleryImages.map((img: string, index: number) => (
                  <button
                    key={index}
                    className={`product-page__thumb ${index === selectedImageIndex ? "active" : ""}`}
                    onClick={() => {
                      setSelectedImageIndex(index);
                      setImageLoading(true);
                    }}
                  >
                    {isVideoUrl(img) ? (
                      <video
                        src={img}
                        muted
                        playsInline
                        preload="metadata"
                        aria-label={`Thumbnail ${index + 1}`}
                      />
                    ) : (
                      <img src={img} alt={`Thumbnail ${index + 1}`} />
                    )}
                  </button>
                ))}
              </div>
            )}
            <div className="product-page__main-image" style={{borderRadius: pageSettings.galleryRadius !== undefined ? `${pageSettings.galleryRadius}px` : undefined}}>
              {discount > 0 && pageSettings.showGalleryDiscount !== false && <span className={`product-page__discount product-page__discount--${pageSettings.galleryDiscountStyle || "pill"}`} style={{ backgroundColor: pageSettings.galleryDiscountStyle === "outline" ? "transparent" : pageSettings.galleryDiscountBackgroundColor || undefined, color: pageSettings.galleryDiscountTextColor || undefined }}>{(pageSettings.galleryDiscountLabel || "{discount}% OFF").replaceAll("{discount}", String(discount))}</span>}
              <div
                className={`product-page__image-skeleton ${!imageLoading ? "hidden" : ""}`}
              />
              {(() => {
                const mediaUrl =
                  galleryImages?.[selectedImageIndex] ||
                  galleryImages?.[0] ||
                  "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?w=600&q=80";
                if (isVideoUrl(mediaUrl)) {
                  return (
                    <video
                      key={mediaUrl}
                      src={mediaUrl}
                      controls
                      playsInline
                      muted
                      loop
                      preload="metadata"
                      className={!imageLoading ? "is-loaded" : ""}
                      onLoadedData={() => setImageLoading(false)}
                      onError={() => setImageLoading(false)}
                    >
                      <source src={mediaUrl} type={videoMimeType(mediaUrl)} />
                    </video>
                  );
                }
                return (
              <img
                    ref={imgRef}
                    key={mediaUrl}
                    src={mediaUrl}
                    alt={product.name}
                onClick={() => pageSettings.galleryZoom && window.open(galleryImages?.[selectedImageIndex] || galleryImages?.[0], "_blank", "noopener,noreferrer")}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    className={!imageLoading ? "is-loaded" : ""}
                    onLoad={() => setImageLoading(false)}
                    onError={() => setImageLoading(false)}
                    style={{ borderRadius: `${pageSettings.galleryRadius ?? 4}px`, cursor: pageSettings.galleryZoom ? "zoom-in" : undefined }}
                  />
                );
              })()}
            </div>
          </div>

          <div className="product-page__info">
            {pageSettings.showBrand !== false && product.brand && (
              <span className="product-page__brand">{product.brand}</span>
            )}

              {pageSettings.showBadges !== false && (isBestseller || isFastSelling) && (
                <div className={`product-page__badge-capsules product-page__badge-capsules--${pageSettings.badgeStyle || "pill"}`}>
                  {isBestseller && (
                    <span className="badge-capsule badge-capsule--bestseller">
                      <Star size={12} className="badge-capsule__icon" />
                      <span>Bestseller</span>
                    </span>
                  )}
                  {isFastSelling && (
                    <span className="badge-capsule badge-capsule--fast-selling">
                      <TrendingUp size={12} className="badge-capsule__icon" />
                      <span>Fast Selling</span>
                    </span>
                  )}
                </div>
              )}

              <h1 className={`product-page__title product-page__title--${pageSettings.titleLayout || "prominent"}`}>{pageSettings.titleOverride || product.name}</h1>

              {pageSettings.showRating !== false && <div className="product-page__rating">
                <span>Ratings : </span>
                {renderStars(product.averageRating || 0)}
              </div>}

              <div className={`product-page__pricing product-page__pricing--${pageSettings.priceLayout || "inline"}`} data-orbit-section-id="product-pricing">
                <span className="product-page__price">
                  ₹{displayPrice?.toLocaleString("en-IN")}
                </span>
                {pageSettings.showComparePrice !== false && originalPrice && (
                  <>
                    <span className="product-page__original-price" style={{color:pageSettings.originalPriceColor}}>
                      ₹{originalPrice.toLocaleString("en-IN")}
                    </span>
                    <span className={`product-page__discount product-page__discount--${pageSettings.priceDiscountStyle || "square"}`} style={{backgroundColor:pageSettings.priceDiscountStyle === "outline" ? "transparent" : pageSettings.discountColor || undefined, color:pageSettings.priceDiscountTextColor || undefined}}>
                      {(pageSettings.priceDiscountLabel || "{discount}% OFF").replaceAll("{discount}", String(discount))}
                    </span>
                  </>
                )}
              </div>

              {pageSettings.showSaleTimer !== false && <div className="product-page__sale-timer">
              <span className="sale-live-badge">{pageSettings.saleLabel || "Sale Is Live!"}</span>
              <span className="sale-countdown">
                <Clock size={16} className="sale-clock-icon" />
                <SaleCountdown />
              </span>
            </div>}
            {pageSettings.showLowStock !== false && lowStock ? <p className="product-page__low-stock">Low stock</p> : null}

            {pageSettings.showRecentSales !== false && recentSalesCount && Number(recentSalesCount) > 0 && (
              <div className="product-page__recent-sales-strip">
                <Users size={16} className="recent-sales-icon" />
                <span className="recent-sales-text">
                  <strong className="recent-sales-highlight">
                    {recentSalesCount} +
                  </strong>{" "}
                  customers bought this in the last 7 days
                </span>
              </div>
            )}

            {product.variants?.length > 0 && (
              <div className={`product-page__variants product-page__variants--${pageSettings.variantLayout || "buttons"}`} data-orbit-section-id="product-variants" style={{"--variant-accent":pageSettings.variantAccent || "#1b4d3e"} as React.CSSProperties}>
                {customOptionKeys.length > 0 ? (
                  customOptionKeys.map((key: string) => (
                    <div key={key} className="product-page__variant-group">
                      <label>
                        {key.charAt(0).toUpperCase() + key.slice(1)}:{" "}
                        <strong>{String(pickedOptions[key] ?? "")}</strong>
                      </label>
                      {isImageOptionType(key) ? (
                        <VariantCardScroller>
                          {getOptionValues(key).map((value: string) => {
                            const optionVariant = getVariantForOption(key, value);
                            return optionVariant
                              ? renderVariantCard(
                                  optionVariant,
                                  value,
                                  pickedOptions[key] === value,
                                  () => handleOptionChange(key, value),
                                )
                              : null;
                          })}
                        </VariantCardScroller>
                      ) : (
                        <div className="product-page__variant-options product-page__variant-options--rects">
                          {getOptionValues(key).map((value: string) => {
                            const unavailable = isOptionValueUnavailable(key, value);
                            return (
                              <button
                                key={value}
                                type="button"
                                className={`product-page__variant-btn ${pickedOptions[key] === value ? "active" : ""} ${unavailable ? "is-unavailable" : ""}`}
                                onClick={() => handleOptionChange(key, value)}
                                disabled={unavailable}
                                aria-disabled={unavailable}
                                aria-pressed={pickedOptions[key] === value}
                                title={unavailable ? `${value} is out of stock` : value}
                              >
                                {value}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="product-page__variant-group">
                    <label>
                      {optionLabel}: <strong>{selectedVariant?.name}</strong>
                    </label>
                    <VariantCardScroller>
                      {product.variants.map((v: any) =>
                        renderVariantCard(
                          v,
                          v.name,
                          selectedVariant?.id === v.id,
                          () =>
                            setSelectedVariant((prev: any) =>
                              prev?.id === v.id ? null : v,
                            ),
                        ),
                      )}
                    </VariantCardScroller>
                  </div>
                )}
                {selectedVariant && pageSettings.showVariantStock !== false && (
                  <p className="product-page__variant-stock">
                    {outOfStock ? "Out of stock" : `${stockLeft} in stock`}
                  </p>
                )}
              </div>
            )}

            {pageSettings.showQuantity !== false && <div className="product-page__quantity" data-orbit-section-id="product-actions">
                <label>Quantity:</label>
                <div className="product-page__quantity-controls">
                  <button
                    disabled={outOfStock}
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  >
                    −
                  </button>
                  <span>{quantity}</span>
                  <button
                    disabled={outOfStock}
                    onClick={() =>
                      setQuantity((prev) => Math.min(stockLeft, prev + 1))
                    }
                  >
                    +
                  </button>
                </div>
              </div>}

              <div className={`product-page__actions product-page__actions--${pageSettings.buttonLayout || "side-by-side"}`} data-orbit-section-id="product-actions">
                <button
                  className="product-page__add-cart"
                  style={{backgroundColor:pageSettings.addCartColor,color:pageSettings.buttonTextColor,borderRadius:pageSettings.buttonRadius!==undefined?`${pageSettings.buttonRadius}px`:undefined}}
                  onClick={handleAddToCart}
                  disabled={purchaseBlocked}
                >
                  <ShoppingBag size={16} />
                  {addedToCart ? "Added!" : pageSettings.addToCartLabel || "Add to Cart"}
                </button>
                <button
                  className="product-page__buy-now"
                  style={{color:pageSettings.buttonTextColor,borderRadius:pageSettings.buttonRadius!==undefined?`${pageSettings.buttonRadius}px`:undefined}}
                  onClick={handleBuyNow}
                  disabled={purchaseBlocked}
                >
                  <span>{pageSettings.buyNowLabel || "Buy Now"}</span>
                  <img
                    src="/buynow.png"
                    alt="Buy Now"
                    className="product-page__buy-now-img"
                  />
                </button>
              </div>
              {needsVariant ? (
                <p className="product-page__out-of-stock">{variantPrompt}</p>
              ) : outOfStock ? (
                <p className="product-page__out-of-stock">This is out of stock</p>
              ) : null}

              {pageSettings.showWishlist !== false && <button
                className={`product-page__wishlist ${liked ? "product-page__wishlist--active" : ""}`}
                onClick={() =>
                  toggleWishlist({
                    id: product.id,
                    name: product.name,
                    price: displayPrice,
                    images: galleryImages.length ? galleryImages : product.images,
                    variants: product.variants,
                  })
                }
              >
                <Heart
                  size={16}
                  fill={liked ? "var(--gold-light, #c9a84c)" : "none"}
                  stroke={liked ? "var(--gold-light, #c9a84c)" : "currentColor"}
                />
                {liked ? "Remove from Wishlist" : "Add to Wishlist"}
              </button>}

              {pageSettings.showWhatsApp === true && String(pageSettings.whatsAppNumber || "").replace(/\D/g, "") && (
                <a className="product-page__whatsapp-action" href={`https://wa.me/${String(pageSettings.whatsAppNumber).replace(/\D/g, "")}?text=${encodeURIComponent(`I have a question about ${product.name}`)}`} target="_blank" rel="noopener noreferrer">{pageSettings.whatsAppLabel || "Ask on WhatsApp"}</a>
              )}

              {coupons && coupons.length > 0 && (
                <SpecialOffersCard coupons={coupons} />
              )}

            <div className="product-page__benefits" data-orbit-section-id="product-benefits">
              {pageSettings.showBenefits !== false && pageBadges.length > 0 ? (
                <div className={`product-page__benefits-grid product-page__benefits-grid--${pageSettings.benefitsLayout||"row"}`}>
                  {pageBadges.map((badge: { icon: string; text: string; color: string }) => (
                    <div className="product-page__benefit" key={`${badge.text}-${badge.icon}-${badge.color}`}>
                      {badge.icon ? (
                        <ColoredBadgeIcon
                          src={badge.icon}
                          color={badge.color}
                          className="product-page__benefit-icon"
                        />
                      ) : null}
                      <span>{badge.text}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="product-page__delivery-banner">
                {pageSettings.deliveryMessage || "Get it delivered in 3-6 days"}
              </div>
              {pageSettings.showStoreLinks !== false && storeLinks.length > 0 ? (
                <div className="product-page__store-links">
                  {storeLinks.map((link: { icon: string; url: string; label: string }, idx: number) => {
                    const content = (
                      <>
                        {link.icon ? (
                          <img
                            src={link.icon}
                            alt=""
                            className="product-page__store-link-icon"
                          />
                        ) : (
                          <ShoppingBag className="product-page__store-link-icon" size={24} />
                        )}
                        {link.label ? <span>{link.label}</span> : null}
                      </>
                    );

                    return link.url ? (
                      <a
                        key={`${link.url || link.label || link.icon}-${idx}`}
                        className="product-page__store-link"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {content}
                      </a>
                    ) : (
                      <div
                        key={`${link.label || link.icon}-${idx}`}
                        className="product-page__store-link product-page__store-link--static"
                        aria-disabled="true"
                      >
                        {content}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Tabs & Content Layer (Scroll Reveal) */}
        <div className="scroll-fade-up">
          <div className={`product-page__tabs product-page__tabs--${pageSettings.descriptionLayout||"plain"}`} data-orbit-section-id="product-description" data-orbit-section-type="productReviews">
            {pageSettings.showDescription !== false && <button
              className={`product-page__tab ${activeTab === "description" ? "active" : ""}`}
              onClick={() => setActiveTab("description")}
            >
              Description
            </button>}
            {pageSettings.showReviews !== false && <button
              className={`product-page__tab ${activeTab === "reviews" ? "active" : ""}`}
              onClick={() => setActiveTab("reviews")}
            >
              Reviews ({product.reviewCount || product.reviews?.length || 0})
            </button>}
            {pageSettings.showShipping !== false && <button
              className={`product-page__tab ${activeTab === "shipping" ? "active" : ""}`}
              onClick={() => setActiveTab("shipping")}
            >
              Shipping
            </button>}
          </div>

          <div className="product-page__tab-content">
          {activeTab === "description" && pageSettings.showDescription !== false && (
            <div className={`product-page__description-container product-page__description-container--${pageSettings.descriptionLayout||"plain"}`}>
              {/* 1. Product Information (Table) */}
              {specifications.length > 0 && (
                <div className="product-page__info-card">
                  <h3 className="product-page__section-title">
                    Product Information
                  </h3>
                  <div className="product-page__specs-table">
                    {specifications.map((spec, idx) => (
                      <div key={idx} className="product-page__spec-row">
                        <span className="product-page__spec-key">
                          {spec.key}
                        </span>
                        <span className="product-page__spec-value">
                          {spec.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Product Description (Rich HTML or Text) */}
              <div className="product-page__desc-card">
                <h3 className="product-page__section-title">
                  Product Description
                </h3>
                {(pageSettings.descriptionOverride || product.description) ? (
                  <div
                    className="product-page__rich-description"
                    dangerouslySetInnerHTML={{
                      __html: decodeAndFormatHtml(pageSettings.descriptionOverride || product.description),
                    }}
                  />
                ) : (
                  <p className="product-page__empty-desc">
                    No description available for this product.
                  </p>
                )}
              </div>
              {descriptionBlocks.map((block) => (
                <section key={block.id} className={`product-page__content-block product-page__content-block--${block.type}`}>
                  <details className="product-page__content-disclosure">
                    <summary className="product-page__content-heading">{block.title}</summary>
                    <div className="product-page__content-body">
                      {block.type === "ingredients" && block.imageUrl && <img className="product-page__content-image" src={block.imageUrl} alt={block.imageAlt || block.title} loading="lazy" />}
                      {block.type === "faq" ? <div className="product-page__faq-list">{block.items?.map((item) => <details key={item.id} className="product-page__faq-item"><summary>{item.question}</summary><div className="product-page__faq-answer">{item.answer}</div></details>)}</div> : block.content ? <div className="product-page__rich-description" dangerouslySetInnerHTML={{ __html: decodeAndFormatHtml(block.content) }} /> : null}
                    </div>
                  </details>
                </section>
              ))}
            </div>
          )}

          {activeTab === "reviews" && pageSettings.showReviews !== false && (
            <div data-orbit-section-id="product-reviews">
            <ProductReviews
              productId={product.id}
              productName={product.name || product.title || "This product"}
              productImage={galleryImages[0]}
              subdomain={subdomain}
              initialReviews={product.reviews || []}
              renderStars={renderStars}
            />
            </div>
          )}

          {activeTab === "shipping" && pageSettings.showShipping !== false && (
              <div className={`product-page__shipping-info product-page__shipping-info--${pageSettings.shippingLayout||"list"}`} data-orbit-section-id="product-shipping" style={{backgroundColor:pageSettings.shippingBackground,color:pageSettings.shippingTextColor} as React.CSSProperties}>
              <h3>{pageSettings.shippingHeading || "Shipping Information"}</h3>
              <ul>
                {(typeof pageSettings.shippingNotes === "string" && pageSettings.shippingNotes.trim()
                  ? pageSettings.shippingNotes.split("\n").map((line: string) => line.trim()).filter(Boolean)
                  : ["Free shipping on orders above ₹999", "Standard delivery: 5-7 business days", "Express delivery: 2-3 business days", "Orders are processed within 24 hours", "Track your order in real-time"]
                ).map((line: string, index: number) => <li key={index}>{line}</li>)}
              </ul>
            </div>
          )}
        </div>
        </div>

        {/* testimonial section */}
        {testimonials &&
          testimonials.enabled !== false &&
          testimonials.testimonials &&
          testimonials.testimonials.length > 0 && (
            <div
              className="w-full flex flex-col items-center justify-center scroll-fade-up"
              style={{ marginTop: "60px" }}
            >
              <div style={{ width: "100%" }}>
                <TestimonialsSection
                  testimonials={testimonials.testimonials}
                  title={testimonials.title || ""}
                  displayType={(testimonials as any).displayType}
                />
              </div>
            </div>
          )}

        {/* Dedicated Product Video Reels Section */}
        {pageSettings.showReels !== false && showReelsSection &&
          reelsSection &&
          reelsSection.enabled !== false &&
          reelsSection.reels &&
          reelsSection.reels.length > 0 && (
            <div
              data-orbit-section-id="product-reels"
              className={`w-full scroll-fade-up product-page__reels product-page__reels--${pageSettings.reelsLayout || "carousel"}`}
              style={{ marginTop: "48px", marginBottom: "8px" }}
            >
              <h2 className="product-reels__heading" style={{color:pageSettings.reelsHeadingColor}}>{pageSettings.reelsHeading || "See what is happening"}</h2>
              <ReelsSection
                reels={reelsSection.reels}
                products={[product, ...relatedProducts]}
                displayType={
                  (({carousel:"carousel",grid:"grid",stories:"stories",featured:"pop"} as Record<string,"carousel"|"grid"|"stories"|"pop">)[pageSettings.reelsLayout] || (showFloatingReel ? "pop" : reelsSection.displayType || "carousel")) as "carousel"|"grid"|"stories"|"pop"|"sales-page"|"ugc"|"shop-carousel"
                }
                heading={reelsSection.heading}
                eyebrow={reelsSection.eyebrow}
                textColor={reelsSection.textColor}
                accentColor={reelsSection.accentColor}
              />
            </div>
          )}
      </section>

    </>
  );
}
