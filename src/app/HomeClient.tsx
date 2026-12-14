"use client";

import { useState, useEffect, useRef, type CSSProperties } from "react";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import ProductsSection from "@/components/ProductsSection";
import ReelsSection from "@/components/ReelsSection";
import TestimonialsSection from "@/components/TestimonialsSection";
import BannersSection from "@/components/BannersSection";
import FaqSection from "@/components/FaqSection";
import TickerBar from "@/components/TickerBar";
import TrustBadgesSection from "@/components/TrustBadgesSection";
import MostBuySection from "@/components/MostBuySection";
import type { HydratedSection } from "@/lib/products";
import {
  categoryCardStyleVars,
  resolveCategoryCardStyle,
  type CategoryImagesConfig,
} from "@/lib/category-card-style";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FestivalCollection, FestivalHero } from "@/components/FestivalExperience";
import { festivalAreaEnabled, festivalIsActive, type FestivalTheme } from "@/lib/festival-theme";
import "./page.css";

interface Product {
  id: string;
  name: string;
  images: string[];
  price: number;
  compareAtPrice?: number;
  category: string;
  slug?: string;
}

interface Customization {
  festivalTheme?: FestivalTheme;
  heroSection?: {
    title: string;
    subtitle: string;
    backgroundImage: string;
    ctaText: string;
    ctaLink: string;
  };
  homePageConfig?: {
    heroEnabled?: boolean;
    featuredEnabled?: boolean;
    categoriesEnabled?: boolean;
    videoUrl?: string;
    images?: string[];
    mediaType?: string;
    imageUrl?: string;
    bannerOverlay?: boolean;
    showBorders?: boolean;
  };
  features?: { title: string; description: string; icon: string }[];
  aboutSection?: { title: string; content: string; image: string };
  newsletter?: { heading: string; subtext: string };
  categoryImages?: CategoryImagesConfig;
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
  testimonialsSection?: {
    enabled?: boolean;
    title?: string;
    displayType?: string;
    testimonials?: Array<{
      id: string;
      name: string;
      description: string;
      image?: string;
      rating?: number;
      date?: string;
      ctaLink?: string;
    }>;
  };
  bannersSection?: {
    enabled?: boolean;
    title?: string;
    banners?: Array<{
      id: string;
      image?: string;
      link?: string;
      title?: string;
      subtitle?: string;
      buttonText?: string;
      openInNewTab?: boolean;
    }>;
  };
  faqSection?: {
    enabled?: boolean;
    title?: string;
    subtitle?: string;
    headingColor?: string;
    displayStyle?: "accordion" | "cards" | "grid";
    faqs?: Array<{
      id: string;
      question: string;
      answer: string;
      isActive?: boolean;
    }>;
  };
  trustBadgesSection?: any;
  mostBuySection?: any;
  tickerBar?: unknown;
  productSections?: Array<Partial<HydratedSection> & { id?: string }>;
  homepageSections?: Array<{
    id: string;
    type: string;
    name: string;
    enabled: boolean;
    refIndex?: number;
    instanceData?: any;
  }>;
}

interface HomeClientProps {
  bestSellers: Product[];
  customization: Customization | null;
  categories: string[];
  productSections?: HydratedSection[];
}

function buildHeroSlides(customization: any | null) {
  let hero = customization?.heroSection;
  if (!hero && Array.isArray(customization?.homepageSections)) {
    const heroBlock = customization.homepageSections.find(
      (b: any) => b?.type === "heroSection",
    );
    if (heroBlock?.instanceData?.heroSection) {
      hero = heroBlock.instanceData.heroSection;
    }
  }

  if (hero) {
    if (Array.isArray(hero.slides) && hero.slides.length > 0) {
      const validSlides = hero.slides.filter(
        (slide: any) => slide && typeof slide === "object",
      );
      if (validSlides.length > 0) {
        return validSlides.map((slide: any, idx: number) => ({
          id: slide.id || idx + 1,
          image:
            slide.backgroundImage ||
            slide.image ||
            slide.imageUrl ||
            customization?.heroBanner ||
            "https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=1400&q=80",
          title: slide.title || slide.headline || "",
          subtitle:
            slide.subtitle || slide.subheadline || slide.description || "",
          cta: slide.ctaText || slide.buttonText || "",
          link: slide.ctaLink || slide.link || "",
          imageFit: slide.imageFit || hero.imageFit || "cover",
          imagePosition: slide.imagePosition || hero.imagePosition || "center",
        }));
      }
    }

    const title = hero.title || hero.headline || "";
    const subtitle =
      hero.subtitle || hero.subheadline || hero.description || "";
    const cta = hero.ctaText || hero.buttonText || "";
    const image =
      hero.backgroundImage ||
      hero.imageUrl ||
      customization?.heroBanner ||
      "";
    const link = hero.ctaLink || "/catalogue";

    if (title || subtitle || cta || image) {
      return [
        {
          id: 1,
          image:
            image ||
            "https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=1400&q=80",
          title,
          subtitle,
          cta,
          link,
          imageFit: hero.imageFit || "cover",
          imagePosition: hero.imagePosition || "center",
        },
      ];
    }
  }

  if (customization?.heroBanner) {
    return [
      {
        id: 1,
        image: customization.heroBanner,
        title: "",
        subtitle: "",
        cta: "Shop Now",
        link: "/catalogue",
      },
    ];
  }

  return [
    {
      id: 1,
      image:
        "https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=1400&q=80",
      title: "Exquisite Handcrafted Jewellery",
      subtitle: "Timeless elegance, crafted with love",
      cta: "Shop Collection",
      link: "/catalogue",
    },
  ];
}

function buildCategories(
  categories: string[],
  customization: any | null,
  bestSellers: Product[],
) {
  if (categories && categories.length > 0) {
    return categories.map((cat) => {
      const catKey = cat.toLowerCase().trim();
      // categoryImages also contains card-style keys, so only strings are images.
      const configuredImage = customization?.categoryImages?.[catKey];
      let image = typeof configuredImage === "string" ? configuredImage : "";

      // If no custom image, use first product image in this category as a fallback
      if (!image && bestSellers && bestSellers.length > 0) {
        const matchingProduct = bestSellers.find(
          (p) => (p.category || "").toLowerCase().trim() === catKey,
        );
        if (
          matchingProduct &&
          matchingProduct.images &&
          matchingProduct.images.length > 0
        ) {
          image = matchingProduct.images[0];
        }
      }

      // Fallback placeholder
      if (!image) {
        image =
          "https://images.unsplash.com/photo-1611591437281-460bfbe1220a?w=400&q=80";
      }

      return {
        name: cat.toUpperCase(),
        path: `/catalogue?category=${encodeURIComponent(catKey)}`,
        image,
      };
    });
  }

  return [];
}

function buildVideoUrl(customization: Customization | null) {
  return (
    customization?.homePageConfig?.videoUrl ||
    "https://d1311wbk6unapo.cloudfront.net/NushopCatalogue/tr:q-50/686907a872a04e21d2c32db3/cat_vid/1755514917928_FM3UBAP14Z_2025-08-18_1.mp4"
  );
}

function DeferredBrandVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { rootMargin: "200px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={inView ? src : undefined}
      autoPlay={inView}
      muted
      loop
      playsInline
      preload="none"
      className="brand-video__player"
    />
  );
}

export default function HomeClient({
  bestSellers,
  customization,
  categories,
  productSections = [],
}: HomeClientProps) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [customizationState, setCustomizationState] = useState(customization);
  const [festivalNow, setFestivalNow] = useState(() => Date.now());

  useEffect(() => {
    if (!customizationState?.festivalTheme?.enabled) return;
    // Check festival active window every 60s instead of every 1s to prevent full-page re-renders
    const interval = window.setInterval(() => setFestivalNow(Date.now()), 60000);
    return () => window.clearInterval(interval);
  }, [customizationState?.festivalTheme?.enabled]);

  const liveProductSections = productSections.map((section, index) => {
    const configuredSections = Array.isArray(customizationState?.productSections)
      ? customizationState.productSections
      : customizationState?.productSections
        ? [customizationState.productSections]
        : [];
    const liveConfig = configuredSections.find((item: any) => item?.id === section.id) || configuredSections[index];
    return liveConfig ? { ...section, ...liveConfig, products: section.products } : section;
  });

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("isEditor") === "true") sessionStorage.setItem("orbitEditorPreview", "true");
    else if (window.parent === window) sessionStorage.removeItem("orbitEditorPreview");
    const handleMessage = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      if (e.data?.type === "ORBIT_SCROLL_TO_SECTION") {
        const { sectionId, sectionType } = e.data;
        let attempts = 0;
        const findAndScroll = () => {
          const sectionNodes = Array.from(
            document.querySelectorAll<HTMLElement>("[data-orbit-section-id], [data-orbit-section-type]"),
          );
          const target =
            (sectionId && sectionNodes.find((node) => node.dataset.orbitSectionId === String(sectionId))) ||
            sectionNodes.find((node) => node.dataset.orbitSectionType === sectionType) ||
            (sectionType === "announcementBar" ? document.querySelector<HTMLElement>(".announcement-bar") : null) ||
            (sectionType === "headerStyle" ? document.querySelector<HTMLElement>(".header") : null) ||
            (["footerContent", "footerStyle", "newsletter"].includes(sectionType)
              ? document.querySelector<HTMLElement>("footer.footer")
              : null);

          if (!target) {
            if (attempts++ < 12) window.setTimeout(findAndScroll, 100);
            return;
          }

          const header = document.querySelector<HTMLElement>(".header");
          const isHeaderTarget = sectionType === "headerStyle" || sectionType === "announcementBar";
          const stickyOffset = isHeaderTarget
            ? 0
            : (header?.getBoundingClientRect().height || 0) + 12;
          const top = window.scrollY + target.getBoundingClientRect().top - stickyOffset;
          window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        };
        findAndScroll();
        return;
      }
      if (e.data?.type === "ORBIT_CUSTOMIZATION_UPDATE") {
        const update = e.data.data;
        if (!update || typeof update !== "object" || Object.keys(update).length === 0) {
          return;
        }
        console.log("[HomeClient] Received customizer update:", update);
        setCustomizationState((prev: any) => ({
          ...(prev || {}),
          ...update,
        }));
      }
    };
    window.addEventListener("message", handleMessage);
    if (window.parent !== window) {
      window.parent.postMessage({ type: "ORBIT_STOREFRONT_PREVIEW_READY" }, "*");
    }
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const heroSlides = buildHeroSlides(customizationState);
  const heroBlock = Array.isArray(customizationState?.homepageSections) ? customizationState.homepageSections.find((section: any) => section?.type === "heroSection") : null;
  const heroConfig = customizationState?.heroSection || heroBlock?.instanceData?.heroSection || {};
  const desktopHeight = ({ compact: ["50vh", "300px", "600px"], standard: ["70vh", "400px", "700px"], tall: ["80vh", "500px", "850px"], full: ["90vh", "600px", "1000px"] } as Record<string, string[]>)[heroConfig.desktopHeight || "standard"] || ["70vh", "400px", "700px"];
  const mobileHeight = ({ compact: "220px", standard: "250px", tall: "320px", full: "420px" } as Record<string, string>)[heroConfig.mobileHeight || "standard"] || "250px";
  const heroRadius = ({ square: "0px", soft: "12px", rounded: "28px", pill: "999px" } as Record<string, string>)[heroConfig.imageShape || "square"] || "0px";
  const heroStyle = {
    "--hero-height": desktopHeight[0],
    "--hero-min-height": desktopHeight[1],
    "--hero-max-height": desktopHeight[2],
    "--hero-mobile-height": mobileHeight,
    "--hero-radius": heroRadius,
    "--hero-overlay-color": heroConfig.overlayColor || "#000000",
    "--hero-overlay-opacity": Math.min(80, Math.max(0, Number(heroConfig.overlayOpacity ?? 0))) / 100,
  } as CSSProperties;

  useEffect(() => {
    setCurrentSlide((current) => Math.max(0, Math.min(current, Math.max(0, heroSlides.length - 1))));
  }, [heroSlides.length]);
  const brandCategories = buildCategories(
    categories,
    customizationState,
    bestSellers,
  );
  const videoUrl = buildVideoUrl(customizationState);
  const nextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % heroSlides.length);
  };

  const prevSlide = () => {
    setCurrentSlide(
      (prev) => (prev - 1 + heroSlides.length) % heroSlides.length,
    );
  };

  useEffect(() => {
    if (heroConfig.autoplay === false || heroSlides.length < 2) return;
    const intervalId = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % heroSlides.length);
    }, Math.max(3, Math.min(10, Number(heroConfig.autoplayInterval || 5))) * 1000);
    return () => window.clearInterval(intervalId);
  }, [heroSlides.length, heroConfig.autoplay, heroConfig.autoplayInterval]);

  const scrollGrid = (direction: "left" | "right") => {
    const grid = document.getElementById("category-grid");
    if (grid) {
      const scrollAmount = direction === "left" ? -340 : 340;
      grid.scrollBy({ left: scrollAmount, behavior: "smooth" });
    }
  };

  const renderHero = () => {
    const festival = customizationState?.festivalTheme;
    if (festivalIsActive(festival, festivalNow) && festival && festivalAreaEnabled(festival, 'hero')) {
      return <><FestivalHero theme={festival} /><FestivalCollection theme={festival} /></>;
    }
    if (
      customizationState?.homePageConfig?.heroEnabled === false ||
      heroSlides.length === 0
    )
      return null;
    return (
      <section className="hero-carousel" data-orbit-section-id="heroSection" style={heroStyle}>
        <div
          className="hero-carousel__track"
          style={{ transform: `translateX(-${currentSlide * 100}%)` }}
        >
          {heroSlides.map((slide: any, index: number) => (
            <div key={slide.id} className="hero-carousel__slide">
              <span className="hero-carousel__overlay" aria-hidden="true" />
              {slide.link ? (
                <Link href={slide.link} className="hero-carousel__image-link">
                  <img
                    src={slide.image}
                    alt={slide.title || "Hero Banner"}
                    className="hero-carousel__image"
                    style={{ objectFit: slide.imageFit || "cover", objectPosition: slide.imagePosition || "center" }}
                    loading={index === 0 ? "eager" : "lazy"}
                    {...(index === 0 ? { fetchPriority: "high" } : {})}
                    decoding="async"
                  />
                </Link>
              ) : (
                <img
                  src={slide.image}
                  alt={slide.title || "Hero Banner"}
                  className="hero-carousel__image"
                  style={{ objectFit: slide.imageFit || "cover", objectPosition: slide.imagePosition || "center" }}
                  loading={index === 0 ? "eager" : "lazy"}
                  {...(index === 0 ? { fetchPriority: "high" } : {})}
                  decoding="async"
                />
              )}
              <div className="hero-carousel__content">
                {slide.title && <h1>{slide.title}</h1>}
                {slide.subtitle && <p>{slide.subtitle}</p>}
                {slide.cta && (
                  <Link href={slide.link} className="hero-carousel__cta">
                    {slide.cta}
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
        {heroSlides.length > 1 && (heroConfig.showArrows !== false || heroConfig.showDots !== false) && (
          <>
            {heroConfig.showArrows !== false && <><button
              className="hero-carousel__nav hero-carousel__nav--prev"
              aria-label="Previous banner slide"
              onClick={prevSlide}
            >
              <ChevronLeft size={24} />
            </button>
            <button
              className="hero-carousel__nav hero-carousel__nav--next"
              aria-label="Next banner slide"
              onClick={nextSlide}
            >
              <ChevronRight size={24} />
            </button></>}
            {heroConfig.showDots !== false && <div className="hero-carousel__dots">
              {heroSlides.map((_: any, index: number) => (
                <button
                  key={index}
                  className={`hero-carousel__dot ${index === currentSlide ? "active" : ""}`}
                  aria-label={`Show banner slide ${index + 1}`}
                  onClick={() => setCurrentSlide(index)}
                />
              ))}
            </div>}
          </>
        )}
      </section>
    );
  };

  const renderReels = () => {
    if (
      customizationState?.reelsSection?.enabled === false ||
      !customizationState?.reelsSection?.reels ||
      customizationState.reelsSection.reels.length === 0
    )
      return null;
    return (
      <ReelsSection
        reels={customizationState.reelsSection.reels}
        displayType={customizationState.reelsSection.displayType || "carousel"}
        products={bestSellers}
        heading={customizationState.reelsSection.heading}
        eyebrow={customizationState.reelsSection.eyebrow}
        textColor={customizationState.reelsSection.textColor}
        accentColor={customizationState.reelsSection.accentColor}
      />
    );
  };

  const renderCategories = () => {
    const cardStyle = resolveCategoryCardStyle(
      customizationState?.categoryImages,
    );
    if (
      customizationState?.homePageConfig?.categoriesEnabled === false ||
      brandCategories.length === 0
    )
      return null;
    return (
      <section className="shop-category scroll-fade-up">
        <h2 className="section-title">SHOP BY CATEGORY</h2>
        <div
          className="shop-category__slider-wrapper"
          style={{ position: "relative" }}
        >
          <div
            id="category-grid"
            className={`shop-category__grid shop-category__grid--${cardStyle.shape}`}
            style={categoryCardStyleVars(cardStyle)}
          >
            {brandCategories.map((cat) => (
              <Link
                key={`shop-${cat.name}`}
                href={cat.path}
                className={`shop-category__card shop-category__card--${cardStyle.shape}`}
              >
                <img
                  src={cat.image}
                  alt={cat.name}
                  className="shop-category__image"
                  loading="lazy"
                  decoding="async"
                />
                <div className={`shop-category__overlay shop-category__overlay--${cardStyle.ctaPosition}`}>
                  <span className="shop-category__name">{cat.name}</span>
                  {cardStyle.ctaEnabled && cardStyle.ctaText.trim() && (
                    <span className={`shop-category__cta shop-category__cta--${cardStyle.ctaStyle}`}>
                      {cardStyle.ctaText.trim()}
                      {cardStyle.ctaStyle === "text" && <span aria-hidden="true"> →</span>}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
          {brandCategories.length > 3 && (
            <>
              <button
                className="category-slider__nav category-slider__nav--prev"
                onClick={() => scrollGrid("left")}
                aria-label="Previous categories"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                className="category-slider__nav category-slider__nav--next"
                onClick={() => scrollGrid("right")}
                aria-label="Next categories"
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}
        </div>
      </section>
    );
  };

  const renderBrandVideo = () => {
    if (customizationState?.homePageConfig?.mediaType === "image") {
      if (!customizationState?.homePageConfig?.imageUrl) return null;
      return (
        <section
          className={`brand-video scroll-fade-up${customizationState?.homePageConfig?.bannerOverlay === false ? " brand-video--fullbleed" : ""}${customizationState?.homePageConfig?.showBorders === false ? " brand-video--no-borders" : ""}`}
        >
          <div className="brand-video__wrapper">
            <img
              src={customizationState.homePageConfig.imageUrl}
              alt="Brand Banner"
              className="brand-video__player"
              loading="lazy"
              decoding="async"
              style={{
                width: "100%",
                height: "auto",
                borderRadius:
                  customizationState?.homePageConfig?.bannerOverlay === false
                    ? "0"
                    : "8px",
                objectFit:
                  customizationState?.homePageConfig?.showBorders === false
                    ? "contain"
                    : "cover",
              }}
            />
          </div>
        </section>
      );
    } else {
      if (!videoUrl) return null;
      return (
        <section
          className={`brand-video scroll-fade-up${customizationState?.homePageConfig?.showBorders === false ? " brand-video--no-borders" : ""}`}
        >
          <div className="brand-video__wrapper">
            <DeferredBrandVideo key={videoUrl} src={videoUrl} />
          </div>
        </section>
      );
    }
  };

  const renderBanners = () => {
    if (
      customizationState?.bannersSection?.enabled === false ||
      !customizationState?.bannersSection?.banners ||
      customizationState.bannersSection.banners.length === 0
    )
      return null;
    return (
      <BannersSection
        banners={customizationState.bannersSection.banners}
        title={customizationState.bannersSection.title}
      />
    );
  };

  const renderProductSection = (sectionId: string, index?: number) => {
    let section = null;
    if (sectionId) {
      section = liveProductSections.find((s) => s.id === sectionId);
    }
    if (!section && typeof index === "number") {
      section = liveProductSections[index];
    }
    if (!section) return null;
    return (
      <ProductsSection
        key={section.id}
        title={section.title}
        subtitle={section.subtitle}
        products={section.products}
        layout={section.layout}
        sliderMode={section.sliderMode}
        backgroundColor={section.backgroundColor}
        titleColor={section.titleColor}
        textColor={section.textColor}
        accentColor={section.accentColor}
        headingAlignment={section.headingAlignment}
        desktopColumns={section.desktopColumns}
        mobileColumns={section.mobileColumns}
        showViewAll={section.showViewAll}
        viewAllLabel={section.viewAllLabel}
        viewAllUrl={section.viewAllUrl}
        editorialEyebrow={section.editorialEyebrow}
        editorialTitle={section.editorialTitle}
        editorialImage={section.editorialImage}
        editorialCtaLabel={section.editorialCtaLabel}
        editorialCtaUrl={section.editorialCtaUrl}
      />
    );
  };

  const renderFeatured = () => {
    if (customizationState?.homePageConfig?.featuredEnabled === false)
      return null;
    if (bestSellers.length > 0) {
      return (
        <section className="featured-collection scroll-fade-up">
          <h2 className="section-title">ALL PRODUCTS</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">
            {bestSellers.slice(0, 16).map((product, idx) => (
              <ProductCard key={product.id} product={product} priority={idx < 4} />
            ))}
          </div>
          {bestSellers.length > 16 && (
            <Link href="/catalogue" className="featured-collection__view-all">View all products</Link>
          )}
        </section>
      );
    } else {
      return (
        <section className="featured-collection scroll-fade-up">
          <h2 className="section-title">ALL PRODUCTS</h2>
          <p style={{ textAlign: "center", color: "#888", padding: "40px" }}>
            No products available
          </p>
        </section>
      );
    }
  };

  const renderTestimonials = () => {
    if (
      customizationState?.testimonialsSection?.enabled === false ||
      !customizationState?.testimonialsSection?.testimonials ||
      customizationState.testimonialsSection.testimonials.length === 0
    )
      return null;
    return (
      <TestimonialsSection
        testimonials={customizationState.testimonialsSection.testimonials}
        title={customizationState.testimonialsSection.title}
        displayType={customizationState.testimonialsSection.displayType}
      />
    );
  };

  const renderTicker = () => (
    <TickerBar config={customizationState?.tickerBar} />
  );

  const renderTrustBadges = () => (
    <TrustBadgesSection config={customizationState?.trustBadgesSection} />
  );

  const renderMostBuy = () => (
    <MostBuySection config={customizationState?.mostBuySection} />
  );

  const renderFaqSection = (instanceData?: any) => {
    const faqData =
      instanceData?.faqSection ||
      instanceData ||
      customizationState?.faqSection;
    if (
      faqData?.enabled === false ||
      !faqData?.faqs ||
      faqData.faqs.length === 0
    )
      return null;
    return (
      <FaqSection
        title={faqData.title}
        subtitle={faqData.subtitle}
        faqs={faqData.faqs}
        headingColor={faqData.headingColor}
        displayStyle={faqData.displayStyle}
      />
    );
  };

  // Determine active section order (either from customization DB or fallback to default layout order)
  const defaultSections = [
    {
      id: "hero-carousel",
      type: "heroSection",
      name: "Hero Banner",
      enabled: true,
    },
    {
      id: "trust-badges",
      type: "trustBadgesSection",
      name: "Trust Badges",
      enabled: true,
    },
    {
      id: "reels-showcase",
      type: "reelsSection",
      name: "Reels Showcase",
      enabled: true,
    },
    {
      id: "category-circles",
      type: "categoryImages",
      name: "Shop by Category",
      enabled: true,
    },
    {
      id: "brand-video-section",
      type: "brandVideo",
      name: "Brand Video",
      enabled: true,
    },
    {
      id: "promo-banners",
      type: "bannersSection",
      name: "Banner Section",
      enabled: true,
    },
    ...liveProductSections.map((sec, idx) => ({
      id: sec.id || `prod-sec-${idx}`,
      type: "productSections",
      name: `Product Section: ${sec.title || "Untitled"}`,
      enabled: true,
      refIndex: idx,
    })),
    {
      id: "most-buy",
      type: "mostBuySection",
      name: "Most Buy Product",
      enabled: true,
    },
    {
      id: "featured-collection",
      type: "featuredProducts",
      name: "All Products",
      enabled: true,
    },
    {
      id: "ticker-bar",
      type: "tickerBar",
      name: "Scrolling Ticker",
      enabled: true,
    },
    {
      id: "testimonials-section",
      type: "testimonialsSection",
      name: "Testimonials",
      enabled: true,
    },
    {
      id: "faq-section",
      type: "faqSection",
      name: "FAQ Section",
      enabled: true,
    },
  ];

  const homepageSections =
    customizationState?.homepageSections || defaultSections;

  // In case of dynamic sync updates where new productSections are added/removed but homepageSections is not yet saved,
  // ensure we dynamically include any productSections not present in homepageSections at the bottom
  const syncedSections = [...homepageSections];
  liveProductSections.forEach((sec, idx) => {
    const exists = syncedSections.some(
      (s: any) =>
        s.type === "productSections" && (s.id === sec.id || s.refIndex === idx),
    );
    if (!exists) {
      syncedSections.push({
        id: sec.id || `prod-sec-${idx}`,
        type: "productSections",
        name: `Product Section: ${sec.title || "Untitled"}`,
        enabled: true,
        refIndex: idx,
      });
    }
  });

  const faqConfig = customizationState?.faqSection;
  if (
    faqConfig &&
    faqConfig.enabled !== false &&
    Array.isArray(faqConfig.faqs) &&
    faqConfig.faqs.length > 0
  ) {
    const hasFaq = syncedSections.some((s: any) => s.type === "faqSection");
    if (!hasFaq) {
      syncedSections.push({
        id: "faq-section",
        type: "faqSection",
        name: "FAQ Section",
        enabled: true,
      });
    }
  }

  const festival = customizationState?.festivalTheme;
  const showFestivalHero = festival && festivalIsActive(festival, festivalNow) && festivalAreaEnabled(festival, 'hero');
  const hasVisibleHeroSection = syncedSections.some((section: any) => section.type === 'heroSection' && section.enabled !== false);

  return (
    <div className="home">
      {showFestivalHero && !hasVisibleHeroSection && <><FestivalHero theme={festival} /><FestivalCollection theme={festival} /></>}
      {syncedSections
        .filter((sec: any) => sec.enabled !== false)
        .map((sec: any) => {
          switch (sec.type) {
            case "heroSection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderHero()}</div>;
            case "trustBadgesSection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderTrustBadges()}</div>;
            case "reelsSection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderReels()}</div>;
            case "categoryImages":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderCategories()}</div>;
            case "brandVideo":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderBrandVideo()}</div>;
            case "bannersSection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderBanners()}</div>;
            case "productSections":
              return (
                <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>
                  {renderProductSection(sec.id, sec.refIndex)}
                </div>
              );
            case "mostBuySection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderMostBuy()}</div>;
            case "featuredProducts":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderFeatured()}</div>;
            case "tickerBar":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderTicker()}</div>;
            case "testimonialsSection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderTestimonials()}</div>;
            case "faqSection":
              return <div key={sec.id} data-orbit-section-id={sec.id} data-orbit-section-type={sec.type}>{renderFaqSection(sec.instanceData)}</div>;
            default:
              return null;
          }
        })}
    </div>
  );
}
