'use client';

import { Suspense, useState, useCallback, useEffect, type CSSProperties } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import ProductCard from '@/components/ProductCard';
import { ProductGridSkeleton } from './Skeleton';
import { fetchCataloguePage } from '@/lib/api';

interface Product {
  id: string;
  name: string;
  price: number;
  images: string[];
  category: string;
  compareAtPrice?: number;
  averageRating?: number;
  reviewCount?: number;
  isFeatured?: boolean;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  isValueCombo?: boolean;
}

interface CatalogueClientProps {
  products: Product[];
  categories: string[];
  total: number;
  hasMore: boolean;
  subdomain: string;
  storeId: string;
  ratingMode: boolean;
  customization?: any;
}

function CatalogueClientInner({ products, categories, total, hasMore, subdomain, storeId, ratingMode, customization: initialCustomization = {} }: CatalogueClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get('category') || 'all';

  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'featured');
  const [isLoading, setIsLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(24);
  const [items, setItems] = useState(products);
  const [more, setMore] = useState(hasMore);
  const [nextOffset, setNextOffset] = useState(products.length);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [liveCustomization, setLiveCustomization] = useState(initialCustomization);

  // Synchronize category state when search parameters change via external navigation (e.g. navbar clicks)
  useEffect(() => {
    const category = searchParams.get('category') || 'all';
    setSelectedCategory(category);
    setSortBy(searchParams.get('sort') || 'featured');
    setIsLoading(false);
    setVisibleCount(24);
  }, [searchParams]);

  // Restore scroll position ONLY when navigating back from product page
  useEffect(() => {
    try {
      // Only restore on back/forward navigation, not fresh arrival
      const navEntries = window.performance?.getEntriesByType?.('navigation') as PerformanceNavigationTiming[] | undefined;
      const navType = navEntries?.[0]?.type;
      const isBackNav = navType === 'back_forward' ||
        (typeof window !== 'undefined' && (window as any).__catalogue_navigating_back === true);

      if (isBackNav) {
        const savedScroll = sessionStorage.getItem('catalogue_scroll_pos');
        if (savedScroll) {
          requestAnimationFrame(() => {
            window.scrollTo({ top: Number(savedScroll), behavior: 'instant' as ScrollBehavior });
          });
        }
      } else {
        // Fresh arrival — scroll to top and clear stale position
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        sessionStorage.removeItem('catalogue_scroll_pos');
      }

      // Always save scroll position so back-nav can restore it
      const saveScroll = () => {
        sessionStorage.setItem('catalogue_scroll_pos', String(window.scrollY));
      };

      window.addEventListener('scroll', saveScroll, { passive: true });
      return () => {
        window.removeEventListener('scroll', saveScroll);
      };
    } catch {}
  }, []);

  const categoryList = categories.length > 0
    ? [{ id: 'all', label: 'All' }, ...categories.map(c => ({ id: c.toLowerCase().replace(/\s+/g, '-'), label: c }))]
    : [{ id: 'all', label: 'All' }, { id: 'jewellery-sets', label: 'Jewellery Sets' }, { id: 'necklace', label: 'Necklace' }, { id: 'earrings', label: 'Earrings' }];

  const selectedStream = searchParams.get('stream') || '';
  const collectionSettingsKey = selectedStream === 'best-seller' ? 'bestSeller' : selectedStream === 'new-arrival' ? 'newArrival' : '';
  const pageSettings = collectionSettingsKey ? liveCustomization?.homePageConfig?.collectionPageSettings?.[collectionSettingsKey] || {} : {};
  const searchQueryParam = searchParams.get('q') || searchParams.get('search') || searchParams.get('query') || '';

  useEffect(() => {
    setLiveCustomization(initialCustomization);
  }, [initialCustomization]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'ORBIT_CUSTOMIZATION_UPDATE') setLiveCustomization(event.data.data || {});
      if (event.data?.type === 'ORBIT_SCROLL_TO_SECTION') {
        const sectionId = String(event.data.sectionId || event.data.sectionType || '');
        document.querySelector(`[data-orbit-section-id="${CSS.escape(sectionId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    const handleSectionClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-orbit-section-id]') : null;
      const sectionId = target?.dataset.orbitSectionId;
      if (sectionId && ['collection-header', 'collection-intro', 'collection-filters', 'collection-toolbar', 'collection-grid'].includes(sectionId)) {
        window.parent.postMessage({ type: 'ORBIT_SECTION_CLICK', sectionId }, '*');
      }
    };
    window.addEventListener('message', handleMessage);
    document.addEventListener('click', handleSectionClick);
    return () => {
      window.removeEventListener('message', handleMessage);
      document.removeEventListener('click', handleSectionClick);
    };
  }, []);

  const handleClearSearch = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    params.delete('search');
    params.delete('query');
    const newQuery = params.toString() ? `?${params.toString()}` : '';
    router.push(`/catalogue${newQuery}`, { scroll: false });
  }, [router, searchParams]);

  const handleCategoryChange = useCallback((categoryId: string) => {
    if (categoryId === selectedCategory && !searchQueryParam) return;
    setIsLoading(true);
    setSelectedCategory(categoryId);
    setVisibleCount(24);

    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    params.delete('search');
    params.delete('query');
    if (categoryId === 'all') {
      params.delete('category');
    } else {
      params.set('category', categoryId);
    }

    const newQuery = params.toString() ? `?${params.toString()}` : '';
    router.push(`/catalogue${newQuery}`, { scroll: false });
  }, [router, searchParams, selectedCategory, searchQueryParam]);

  const handleSortChange = useCallback((nextSort: string) => {
    if (nextSort === sortBy) return;
    setSortBy(nextSort);
    setIsLoading(true);
    const params = new URLSearchParams(searchParams.toString());
    if (nextSort === 'featured') params.delete('sort');
    else params.set('sort', nextSort);
    router.push(`/catalogue${params.size ? `?${params}` : ''}`, { scroll: false });
  }, [router, searchParams, sortBy]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !more) return;
    setLoadingMore(true);
    setLoadError('');
    try {
      const category = categoryList.find(entry => entry.id === selectedCategory)?.label;
      const page = await fetchCataloguePage(subdomain, storeId, {
        category: selectedCategory === 'all' ? undefined : category || selectedCategory,
        search: searchQueryParam,
        stream: selectedStream,
        sort: sortBy === 'price-low' || sortBy === 'price-high' ? sortBy : undefined,
        offset: nextOffset,
        limit: 24,
      });
      setItems(current => [...current, ...page.products.filter(product => !current.some(item => item.id === product.id))]);
      setNextOffset(page.pagination.offset + page.products.length);
      setMore(page.pagination.hasMore);
    } catch {
      setLoadError('Could not load more products. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, more, categoryList, selectedCategory, subdomain, storeId, searchQueryParam, selectedStream, sortBy, nextOffset]);

  const filteredProducts = (ratingMode ? products : items).filter(p => {
    if (!ratingMode) return true;
    // 1. Filter by search query
    if (searchQueryParam) {
      const q = searchQueryParam.toLowerCase().trim();
      const nameMatch = p.name?.toLowerCase().includes(q);
      const categoryMatch = p.category?.toLowerCase().includes(q);
      if (!nameMatch && !categoryMatch) return false;
    }
    // 2. Filter by category
    if (selectedCategory !== 'all') {
      const matchCat = p.category?.toLowerCase().replace(/\s+/g, '-') === selectedCategory.toLowerCase();
      if (!matchCat) return false;
    }
    // 3. Filter by stream
    if (selectedStream) {
      const s = selectedStream.toLowerCase();
      if (s === 'featured' && !p.isFeatured) return false;
      if (s === 'best-seller' && !p.isBestSeller) return false;
      if (s === 'new-arrival' && !p.isNewArrival) return false;
      if (s === 'value-combo' && !p.isValueCombo) return false;
    }
    return true;
  });

  const sortedProducts = ratingMode ? [...filteredProducts].sort((a, b) => {
    switch (sortBy) {
      case 'price-low': return a.price - b.price;
      case 'price-high': return b.price - a.price;
      case 'rating': return (b.averageRating || 0) - (a.averageRating || 0);
      default: return 0;
    }
  }) : filteredProducts;
  const resultCount = ratingMode ? sortedProducts.length : total;

  let categoryLabel = categoryList.find(c => c.id === selectedCategory)?.label || 'All Products';
  if (searchQueryParam) {
    categoryLabel = `Results for "${searchQueryParam}"`;
  } else if (selectedStream) {
    const streamName = (selectedStream || '')
      .split('-')
      .filter(Boolean)
      .map(w => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
      .join(' ');
    categoryLabel = `${streamName} Products`;
  }

  const introSection = pageSettings.showIntro && (pageSettings.introTitle || pageSettings.introText) ? (
    <section className={`catalogue__intro catalogue__intro--${pageSettings.introStyle || 'plain'}`} data-orbit-section-id="collection-intro">
      {pageSettings.introTitle && <h2>{pageSettings.introTitle}</h2>}
      {pageSettings.introText && <p>{pageSettings.introText}</p>}
    </section>
  ) : null;

  return (
    <div className={`catalogue catalogue--filters-${pageSettings.filterPosition || 'left'} catalogue--mobile-${pageSettings.mobileFilterLayout || 'chips'} catalogue--cards-${pageSettings.cardStyle || 'standard'}${selectedStream === 'best-seller' ? ' catalogue--stream-best-seller' : ''}${selectedStream === 'new-arrival' ? ' catalogue--stream-new-arrival' : ''}${pageSettings.showCategories === false ? ' catalogue--no-categories' : ''}`} style={{ '--catalogue-columns': pageSettings.desktopColumns || 3, '--catalogue-mobile-columns': pageSettings.mobileColumns || 2, '--catalogue-grid-gap': `${pageSettings.gridGap ?? 20}px`, '--catalogue-mobile-grid-gap': `${pageSettings.mobileGridGap ?? 12}px`, '--catalogue-filter-accent': pageSettings.filterAccent || undefined, '--catalogue-heading-color': pageSettings.headingColor || undefined, '--catalogue-heading-bg': pageSettings.headingBackground || undefined } as CSSProperties}>
      <div className={`catalogue__header catalogue__header--${pageSettings.headingAlign || 'center'}`} data-orbit-section-id="collection-header">
        <div>
          <h1>{(pageSettings.title || categoryLabel).toUpperCase()}</h1>
          {pageSettings.subtitle && <p className="catalogue__subtitle">{pageSettings.subtitle}</p>}
          {searchQueryParam && (
            <button 
              onClick={handleClearSearch}
              style={{
                background: 'none',
                border: '1px solid rgba(0,0,0,0.2)',
                borderRadius: '16px',
                padding: '2px 10px',
                fontSize: '12px',
                cursor: 'pointer',
                marginTop: '4px'
              }}
            >
              Clear search ✕
            </button>
          )}
        </div>
        {pageSettings.showProductCount !== false && <span className="catalogue__count">{resultCount} items</span>}
      </div>

      {introSection && pageSettings.introPosition !== 'above-products' && introSection}

      <div className="catalogue__layout">
        {pageSettings.showCategories !== false && <aside className="catalogue__sidebar" data-orbit-section-id="collection-filters">
          <div className="catalogue__filter-group">
            <h3>Categories</h3>
            <div className="catalogue__filter-options">
              {categoryList.map((cat) => (
                <label key={cat.id} className="catalogue__filter-option">
                  <input
                    type="radio"
                    name="category"
                    checked={selectedCategory === cat.id && !searchQueryParam}
                    onChange={() => handleCategoryChange(cat.id)}
                  />
                  <span>{cat.label}</span>
                </label>
              ))}
            </div>
            <select className="catalogue__mobile-category-select" value={selectedCategory} onChange={(event) => handleCategoryChange(event.target.value)} aria-label="Filter by category">
              {categoryList.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </div>
        </aside>}

        <div className="catalogue__main">
          {introSection && pageSettings.introPosition === 'above-products' && introSection}
          <div className="catalogue__toolbar" data-orbit-section-id="collection-toolbar">
            {pageSettings.showProductCount !== false && <span>{resultCount} products</span>}
            {pageSettings.showSort !== false && <select value={sortBy} onChange={(e) => handleSortChange(e.target.value)} aria-label="Sort products">
              <option value="featured">Featured</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
              <option value="rating">Top Rated</option>
            </select>}
          </div>

          {isLoading ? (
            <ProductGridSkeleton count={6} />
          ) : sortedProducts.length === 0 ? (
            <div className="catalogue__empty">
              <p>No products found {searchQueryParam ? `matching "${searchQueryParam}"` : 'in this category'}.</p>
              {searchQueryParam && (
                <button 
                  onClick={handleClearSearch}
                  style={{
                    marginTop: '12px',
                    padding: '8px 16px',
                    backgroundColor: '#2f4156',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer'
                  }}
                >
                  View All Products
                </button>
              )}
            </div>
          ) : (
            <div className="catalogue__grid" data-orbit-section-id="collection-grid">
              {(ratingMode ? sortedProducts.slice(0, visibleCount) : sortedProducts).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
          {!isLoading && (ratingMode ? sortedProducts.length > visibleCount : more) && (
            <button
              type="button"
              className="catalogue__load-more"
              disabled={loadingMore}
              onClick={() => ratingMode ? setVisibleCount((count) => count + 24) : void loadMore()}
            >
              {loadingMore ? 'Loading products…' : 'Show more products'}
            </button>
          )}
          {loadError && <p role="alert">{loadError}</p>}
        </div>
      </div>
    </div>
  );
}

export default function CatalogueClient(props: CatalogueClientProps) {
  return (
    <Suspense fallback={<ProductGridSkeleton count={6} />}>
      <CatalogueClientInner {...props} />
    </Suspense>
  );
}
