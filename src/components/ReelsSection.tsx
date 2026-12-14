'use client';

import React, { useState, useEffect, useRef, type CSSProperties } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pause, Play, Video } from 'lucide-react';
import './ReelsSection.css';
import { videoMimeType } from '@/lib/media-type';

interface Reel {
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
}

interface ReelProduct {
  id: string;
  slug?: string;
  name: string;
  price?: number | string;
  compareAtPrice?: number | string;
  images?: string[];
}

export type ReelDisplayType = 'grid' | 'carousel' | 'stories' | 'pop' | 'sales-page' | 'ugc' | 'shop-carousel';

interface ReelsSectionProps {
  reels: Reel[];
  displayType?: ReelDisplayType;
  products?: ReelProduct[];
  heading?: string;
  eyebrow?: string;
  textColor?: string;
  accentColor?: string;
}

export default function ReelsSection({
  reels,
  displayType = "carousel",
  products = [],
  heading,
  eyebrow,
  textColor,
  accentColor,
}: ReelsSectionProps) {
  const activeReels = (reels || []).filter(
    (reel) =>
      reel &&
      typeof reel.videoUrl === "string" &&
      reel.videoUrl.trim() !== "",
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [windowWidth, setWindowWidth] = useState(1200);
  const [inView, setInView] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const [isPopOpen, setIsPopOpen] = useState(true);
  const [playingReelId, setPlayingReelId] = useState<string | null>(null);
  const shopTrackRef = useRef<HTMLDivElement>(null);
  const reelStyle = {
    ...(textColor ? { '--reels-text-color': textColor } : {}),
    ...(accentColor ? { '--reels-accent-color': accentColor } : {}),
  } as CSSProperties;

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    handleResize();
    window.addEventListener('resize', handleResize);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    if (sectionRef.current) observer.observe(sectionRef.current);

    return () => {
      window.removeEventListener('resize', handleResize);
      observer.disconnect();
    };
  }, []);

  if (!activeReels || activeReels.length === 0) return null;

  if (displayType === 'shop-carousel') {
    return (
      <section id="store-reels" ref={sectionRef} className="store-reels store-reels--shop-carousel" style={reelStyle}>
        <ReelsHeading eyebrow={eyebrow || 'Shop by video'} title={heading || 'Shop the look'} />
        <div className="store-reels__shop-shell">
          {activeReels.length > 3 && (
            <>
              <button type="button" className="store-reels__shop-nav store-reels__shop-nav--prev" onClick={() => shopTrackRef.current?.scrollBy({ left: -360, behavior: 'smooth' })} aria-label="Previous videos"><ChevronLeft size={20} /></button>
              <button type="button" className="store-reels__shop-nav store-reels__shop-nav--next" onClick={() => shopTrackRef.current?.scrollBy({ left: 360, behavior: 'smooth' })} aria-label="Next videos"><ChevronRight size={20} /></button>
            </>
          )}
          <div className="store-reels__shop-track" ref={shopTrackRef} role="region" tabIndex={0} aria-roledescription="carousel" aria-label="Shoppable product videos">
            {activeReels.map((reel, index) => {
              const product = products.find((item) => item.id === reel.productId);
              const isProductLinked = Boolean(reel.productId || product);
              const productName = product?.name || reel.productName || (isProductLinked ? reel.category || reel.title : '') || `Video ${index + 1}`;
              const poster = reel.posterUrl || product?.images?.[0] || (isProductLinked ? reel.productImage : '') || '';
              const productThumb = product?.images?.[0] || (isProductLinked ? reel.productImage : '') || '';
              const productHref = isProductLinked && product
                ? `/product/${product.slug || product.id}`
                : isProductLinked
                  ? `/product/${reel.productSlug || reel.productId}`
                  : reel.ctaLink || (reel.category ? `/catalogue?category=${encodeURIComponent(reel.category)}` : '');
              const showShopLink = Boolean(isProductLinked || reel.ctaLink || reel.category);
              const rawPrice = product?.price ?? reel.productPrice;
              const price = rawPrice == null ? null : Number(rawPrice);
              const compareAt = product?.compareAtPrice == null ? null : Number(product.compareAtPrice);
              const isPlaying = playingReelId === reel.id;
              return (
                <article className="store-reels__shop-card" key={reel.id}>
                  <div className="store-reels__shop-media">
                    {isPlaying ? (
                      <video key={reel.id} src={reel.videoUrl} poster={poster || undefined} autoPlay muted loop playsInline preload="auto" />
                    ) : poster ? (
                      <img src={poster} alt={`${productName} video preview`} loading="lazy" decoding="async" />
                    ) : (
                      <div className="store-reels__shop-placeholder"><Video size={28} /><span>Video preview</span></div>
                    )}
                    {isProductLinked && <Link href={productHref} className="store-reels__shop-product-overlay" aria-label={`View ${productName}`} />}
                    <button type="button" className="store-reels__shop-play" onClick={() => setPlayingReelId(isPlaying ? null : reel.id)} aria-label={`${isPlaying ? 'Pause' : 'Play'} ${productName} video`} aria-pressed={isPlaying}>
                      {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                    </button>
                    {(reel.sub || reel.title) && <span className="store-reels__shop-tag">{reel.sub || reel.title}</span>}
                  </div>
                  <div className="store-reels__shop-info">
                    {isProductLinked ? (
                      <Link href={productHref} className="store-reels__shop-product">
                        {productThumb && <img src={productThumb} alt="" loading="lazy" decoding="async" />}
                        <span><strong>{productName}</strong>{price != null && Number.isFinite(price) && <span className="store-reels__shop-price">₹{price.toLocaleString('en-IN')}{compareAt != null && Number.isFinite(compareAt) && compareAt > price && <del>₹{compareAt.toLocaleString('en-IN')}</del>}</span>}</span>
                      </Link>
                    ) : (
                      <div className="store-reels__shop-standalone"><strong>{reel.title || reel.sub || `Video ${index + 1}`}</strong>{reel.sub && reel.title && <span>{reel.sub}</span>}</div>
                    )}
                    {showShopLink && <Link href={productHref || '/catalogue'} className="store-reels__shop-cta">{isProductLinked ? 'Shop now' : `Shop ${reel.category || 'now'}`} <span aria-hidden="true">→</span></Link>}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  const isMobile = windowWidth <= 640;
  const isTablet = windowWidth > 640 && windowWidth <= 1024;
  const minSwipeDistance = 50;

  const handleNext = () => setCurrentIndex((prev) => (prev + 1) % activeReels.length);
  const handlePrev = () => setCurrentIndex((prev) => (prev - 1 + activeReels.length) % activeReels.length);

  const handleReelClick = (idx: number) => {
    if (idx === currentIndex) {
      setIsMuted(!isMuted);
    } else {
      setCurrentIndex(idx);
      setIsMuted(true);
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };
  const onTouchMove = (e: React.TouchEvent) => setTouchEnd(e.targetTouches[0].clientX);
  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    if (distance > minSwipeDistance) handleNext();
    if (distance < -minSwipeDistance) handlePrev();
  };

  if (displayType === 'grid') {
    return (
      <section id="store-reels" ref={sectionRef} className="store-reels store-reels--gallery" style={reelStyle}>
        <ReelsHeading eyebrow={eyebrow || "Shop the videos"} title={heading || "Watch, discover and shop"} />
        <div className="store-reels__grid">
          {activeReels.map((reel) => <GalleryReel key={reel.id} reel={reel} inView={inView} />)}
        </div>
      </section>
    );
  }

  if (displayType === 'stories') {
    const activeReel = activeReels[currentIndex];
    return (
      <section id="store-reels" ref={sectionRef} className="store-reels store-reels--stories" style={reelStyle}>
        <ReelsHeading eyebrow={eyebrow || "New stories"} title={heading || "See what is happening"} />
        <div className="store-reels__story-picker" aria-label="Video stories">
          {activeReels.map((reel, idx) => (
            <button key={reel.id} type="button" className={`store-reels__story${idx === currentIndex ? ' store-reels__story--active' : ''}`} onClick={() => setCurrentIndex(idx)}>
              <span className="store-reels__story-ring"><video src={inView ? `${reel.videoUrl}#t=0.001` : undefined} muted playsInline preload="metadata" /></span>
              <span>{reel.sub || reel.category || `Story ${idx + 1}`}</span>
            </button>
          ))}
        </div>
        <div className="store-reels__story-player">
          <video key={activeReel.id} src={inView ? activeReel.videoUrl : undefined} controls autoPlay={inView} muted loop playsInline preload="metadata" />
          <VideoDetails reel={activeReel} />
        </div>
      </section>
    );
  }

  if (displayType === 'pop') {
    const activeReel = activeReels[currentIndex];
    return (
      <section id="store-reels" ref={sectionRef} className="store-reels store-reels--pop" style={reelStyle}>
        <ReelsHeading eyebrow="Featured video" title="See it in action" />
        <p className="store-reels__pop-copy">Watch our latest product video while you continue shopping.</p>
        {isPopOpen ? (
          <aside className="store-reels__pop-card" aria-label="Featured shopping video">
            <button type="button" className="store-reels__pop-close" onClick={() => setIsPopOpen(false)} aria-label="Close video">×</button>
            <video key={activeReel.id} src={isPopOpen ? activeReel.videoUrl : undefined} controls autoPlay={isPopOpen} muted loop playsInline preload="metadata" />
            <VideoDetails reel={activeReel} compact />
            {activeReels.length > 1 && <button type="button" className="store-reels__pop-next" onClick={handleNext}>Next video ›</button>}
          </aside>
        ) : (
          <button type="button" className="store-reels__pop-reopen" onClick={() => setIsPopOpen(true)}>▶ Watch video</button>
        )}
      </section>
    );
  }

  if (displayType === 'sales-page') {
    const activeReel = activeReels[currentIndex];
    return (
      <section id="store-reels" ref={sectionRef} className="store-reels store-reels--sales" style={reelStyle}>
        <div className="store-reels__sales-player"><video key={activeReel.id} src={inView ? activeReel.videoUrl : undefined} controls autoPlay={inView} muted loop playsInline preload="none" /></div>
        <div className="store-reels__sales-content">
          <ReelsHeading eyebrow={activeReel.sub || 'Video shopping'} title={activeReel.title || 'Watch it. Love it. Shop it.'} />
          <ReelProductLink reel={activeReel} />
          <div className="store-reels__sales-thumbs">
            {activeReels.map((reel, idx) => (
              <button key={reel.id} type="button" className={idx === currentIndex ? 'is-active' : ''} onClick={() => setCurrentIndex(idx)}>
                <video src={inView ? `${reel.videoUrl}#t=0.001` : undefined} muted playsInline preload="metadata" /><span>{reel.title || `Video ${idx + 1}`}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (displayType === 'ugc') {
    return (
      <section id="store-reels" ref={sectionRef} className="store-reels store-reels--ugc" style={reelStyle}>
        <div className="store-reels__ugc-intro">
          <span className="store-reels__ugc-icon">＋</span><p className="store-reels__eyebrow">Community spotlight</p>
          <h2>Real stories from our customers</h2><p>Explore product reviews, unboxings and everyday inspiration shared by our community.</p>
        </div>
        <div className="store-reels__ugc-grid">{activeReels.map((reel) => <GalleryReel key={reel.id} reel={reel} compact inView={inView} />)}</div>
      </section>
    );
  }

  return (
    <section id="store-reels" ref={sectionRef} className="store-reels" style={reelStyle}>
      <div
        className="store-reels__track"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {/* Desktop navigation arrows */}
        <button onClick={handlePrev} className="store-reels__nav store-reels__nav--prev" aria-label="Previous reel">
          ‹
        </button>
        <button onClick={handleNext} className="store-reels__nav store-reels__nav--next" aria-label="Next reel">
          ›
        </button>

        {activeReels.map((reel, idx) => {
          const diff = idx - currentIndex;
          let offset = diff;
          const halfLen = Math.floor(activeReels.length / 2);
          if (offset > halfLen) offset -= activeReels.length;
          if (offset < -halfLen) offset += activeReels.length;

          let translateX = '0';
          let scale = '1';
          let zIndex = 30;
          let opacity = 1;
          let blur = false;

          if (offset === 0) {
            translateX = '0';
            scale = '1';
            zIndex = 30;
            opacity = 1;
          } else if (offset === -1) {
            translateX = isMobile ? '-105%' : isTablet ? '-90%' : '-65%';
            scale = isMobile ? '0.9' : '0.85';
            zIndex = 20;
            opacity = isMobile ? 0.5 : 0.85;
            blur = true;
          } else if (offset === 1) {
            translateX = isMobile ? '105%' : isTablet ? '90%' : '65%';
            scale = isMobile ? '0.9' : '0.85';
            zIndex = 20;
            opacity = isMobile ? 0.5 : 0.85;
            blur = true;
          } else if (offset === -2) {
            translateX = isMobile || isTablet ? '-200%' : '-130%';
            scale = isMobile || isTablet ? '0.5' : '0.7';
            zIndex = 10;
            opacity = isMobile || isTablet ? 0 : 0.5;
            blur = true;
          } else if (offset === 2) {
            translateX = isMobile || isTablet ? '200%' : '130%';
            scale = isMobile || isTablet ? '0.5' : '0.7';
            zIndex = 10;
            opacity = isMobile || isTablet ? 0 : 0.5;
            blur = true;
          }

          return (
            <ReelCard
              key={reel.id}
              reel={reel}
              offset={offset}
              isMuted={isMuted}
              inView={inView}
              translateX={translateX}
              scale={scale}
              zIndex={zIndex}
              opacity={opacity}
              blur={blur}
              onToggleMute={() => setIsMuted(!isMuted)}
              onClick={() => handleReelClick(idx)}
            />
          );
        })}
      </div>

      {/* Mobile controls */}
      <div className="store-reels__mobile-controls">
        <button onClick={handlePrev} className="store-reels__arrow" aria-label="Previous">‹</button>
        <div className="store-reels__dots">
          {activeReels.map((_, i) => (
            <div
              key={i}
              className={`store-reels__dot${i === currentIndex ? ' store-reels__dot--active' : ''}`}
            />
          ))}
        </div>
        <button onClick={handleNext} className="store-reels__arrow" aria-label="Next">›</button>
      </div>

      {/* Desktop dots */}
      <div className="store-reels__dots-desktop">
        {activeReels.map((_, i) => (
          <div
            key={i}
            className={`store-reels__dot${i === currentIndex ? ' store-reels__dot--active' : ''}`}
          />
        ))}
      </div>

      {/* Caption */}
      <div className="store-reels__caption">
        <span className="store-reels__sub">{activeReels[currentIndex].sub}</span>
        <h4 className="store-reels__title">{activeReels[currentIndex].title}</h4>
        <ReelProductLink reel={activeReels[currentIndex]} />
      </div>
    </section>
  );
}

function ReelsHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return <header className="store-reels__heading"><p className="store-reels__eyebrow">{eyebrow}</p><h2>{title}</h2></header>;
}

function ReelProductLink({ reel }: { reel: Reel }) {
  const href = reel.productId
    ? `/product/${reel.productSlug || reel.productId}`
    : reel.ctaLink || (reel.category ? `/catalogue?category=${encodeURIComponent(reel.category)}` : '');
  if (!href) return null;
  const label = reel.productId
    ? `Shop ${reel.productName || reel.title || 'this product'}`
    : `Shop ${reel.category || 'now'}`;
  return <Link href={href} className="store-reels__cta">{label} <span aria-hidden="true">→</span></Link>;
}

function VideoDetails({ reel, compact = false }: { reel: Reel; compact?: boolean }) {
  return (
    <div className={`store-reels__details${compact ? ' store-reels__details--compact' : ''}`}>
      {reel.sub && <span>{reel.sub}</span>}{reel.title && <h3>{reel.title}</h3>}
      <ReelProductLink reel={reel} />
    </div>
  );
}

function GalleryReel({ reel, compact = false, inView }: { reel: Reel; compact?: boolean; inView: boolean }) {
  return (
    <article className={`store-reels__gallery-card${compact ? ' store-reels__gallery-card--compact' : ''}`}>
      <video src={inView ? `${reel.videoUrl}#t=0.001` : undefined} controls muted loop playsInline preload="metadata" /><VideoDetails reel={reel} compact={compact} />
    </article>
  );
}

function ReelCard({
  reel, offset, isMuted, inView, translateX, scale, zIndex, opacity, blur, onToggleMute, onClick,
}: {
  reel: Reel;
  offset: number;
  isMuted: boolean;
  inView: boolean;
  translateX: string;
  scale: string;
  zIndex: number;
  opacity: number;
  blur: boolean;
  onToggleMute: () => void;
  onClick: () => void;
}) {
  const isActive = offset === 0;
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!videoRef.current) return;
    if (isActive) {
      videoRef.current.play().catch(() => {});
    } else {
      videoRef.current.pause();
    }
  }, [isActive]);

  return (
    <div
      onClick={onClick}
      className={`store-reels__card${blur ? ' store-reels__card--blur' : ''}`}
      style={{
        transform: `translateX(${translateX}) scale(${scale})`,
        zIndex,
        opacity,
      }}
    >
      {isActive && (
        <button
          onClick={(e) => { e.stopPropagation(); onToggleMute(); }}
          className="store-reels__mute"
          aria-label="Toggle mute"
        >
          {isMuted ? '🔇' : '🔊'}
        </button>
      )}

      {inView && (
        <video
          ref={videoRef}
          muted={!isActive || isMuted}
          loop
          playsInline
          preload={isActive ? 'auto' : 'metadata'}
          className="store-reels__video"
        >
          <source src={reel.videoUrl} type={videoMimeType(reel.videoUrl)} />
        </video>
      )}
    </div>
  );
}
