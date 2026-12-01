"use client";

import { useEffect, useMemo, useState } from "react";
import ProductCard from "@/components/ProductCard";
import { getApiBase, withStoreId } from "@/lib/config";
import { resolveMediaTree } from "@/lib/media";

type Settings = Record<string, any>;

export default function RelatedProductsClient({
  initialProducts,
  productId,
  targetCategory,
  fallbackCategory,
  subdomain,
  storeId,
  initialSettings,
}: {
  initialProducts: any[];
  productId: string;
  targetCategory?: string;
  fallbackCategory?: string;
  subdomain: string;
  storeId: string;
  initialSettings: Settings;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [products, setProducts] = useState(initialProducts);
  const source = settings.relatedSource || "same-category";

  useEffect(() => {
    const onCustomization = (event: MessageEvent) => {
      if (event.data?.type !== "ORBIT_CUSTOMIZATION_UPDATE") return;
      const home = event.data.data?.homePageConfig || {};
      setSettings({ ...home.productPageSettings, ...home.productPageOverrides?.[productId] });
    };
    window.addEventListener("message", onCustomization);
    return () => window.removeEventListener("message", onCustomization);
  }, [productId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const url = new URL(withStoreId(`${getApiBase()}/${encodeURIComponent(subdomain || "preview")}/products`, storeId));
      url.searchParams.set("reviewMode", "summary");
      url.searchParams.set("limit", "12");
      url.searchParams.set("offset", "0");
      if (source === "same-category" && targetCategory) url.searchParams.set("category", targetCategory);
      if (source === "best-sellers") url.searchParams.set("isBestSeller", "true");
      if (source === "featured") url.searchParams.set("isFeatured", "true");
      const response = await fetch(url.toString(), { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to refresh related products");
      const payload = await response.json();
      const page = resolveMediaTree(payload.data || {}) as any;
      let next = Array.isArray(page.products) ? page.products.filter((product: any) => product.id !== productId).slice(0, 4) : [];
      if (!next.length && fallbackCategory && fallbackCategory !== targetCategory) {
        const fallbackUrl = new URL(withStoreId(`${getApiBase()}/${encodeURIComponent(subdomain || "preview")}/products`, storeId));
        fallbackUrl.searchParams.set("reviewMode", "summary");
        fallbackUrl.searchParams.set("limit", "8");
        fallbackUrl.searchParams.set("category", fallbackCategory);
        const fallbackResponse = await fetch(fallbackUrl.toString(), { cache: "no-store" });
        if (fallbackResponse.ok) {
          const fallbackPayload = await fallbackResponse.json();
          const fallbackPage = resolveMediaTree(fallbackPayload.data || {}) as any;
          next = Array.isArray(fallbackPage.products) ? fallbackPage.products.filter((product: any) => product.id !== productId).slice(0, 4) : [];
        }
      }
      if (!cancelled && next.length) setProducts(next);
    };
    load().catch(() => {});
    return () => { cancelled = true; };
  }, [source, productId, targetCategory, fallbackCategory, subdomain, storeId]);

  const columns = Math.min(6, Math.max(2, Number(settings.relatedColumns) || 4));
  const style = useMemo(() => ({ "--related-columns": columns, "--related-image-fit": settings.relatedImageFit || "cover" }) as React.CSSProperties, [columns, settings.relatedImageFit]);
  if (!products.length) return null;

  return (
    <section hidden={settings.showRelatedProducts === false} className={`featured-collection scroll-fade-up product-page__related product-related--${settings.relatedLayout || "grid"}`} data-orbit-section-id="related-products">
      <h2 className="section-title inline-block mb-2">{settings.relatedHeading || "YOU MAY ALSO LIKE"}</h2>
      <div className="product-related__grid" style={style}>
        {products.map((product: any) => <ProductCard key={product.id} product={product} />)}
      </div>
    </section>
  );
}
