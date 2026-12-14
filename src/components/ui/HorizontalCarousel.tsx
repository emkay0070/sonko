import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { UI_CONTROL, UI_TEXT } from './tokens';

export interface HorizontalCarouselProps {
  children: React.ReactNode;
  itemCount: number;
  activeIndex: number;
  onActiveIndexChange?: (nextIndex: number) => void;
  ariaLabel: string;
  itemLabels?: ReadonlyArray<string>;
  showIndicators?: boolean;
  showCounter?: boolean;
  className?: string;
  trackClassName?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function HorizontalCarousel({
  children,
  itemCount,
  activeIndex,
  onActiveIndexChange,
  ariaLabel,
  itemLabels,
  showIndicators = true,
  showCounter = true,
  className = '',
  trackClassName = '',
}: HorizontalCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(itemCount > 1);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const updateScrollBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(maxScroll - el.scrollLeft > 8);
  }, []);

  useEffect(() => {
    updateScrollBounds();
    const el = trackRef.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollBounds) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateScrollBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollBounds);
    };
  }, [itemCount, updateScrollBounds]);

  const scrollToItem = useCallback((index: number) => {
    const el = trackRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(itemCount - 1, index));
    const child = el.children[clamped] as HTMLElement | undefined;
    if (!child) return;

    const childCenter = child.offsetLeft + child.offsetWidth / 2;
    const targetLeft = Math.max(
      0,
      Math.min(el.scrollWidth - el.clientWidth, childCenter - el.clientWidth / 2)
    );
    el.scrollTo({
      left: targetLeft,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [itemCount]);

  // Keep selected item comfortably framed whenever activeIndex changes
  useEffect(() => {
    scrollToItem(activeIndex);
  }, [activeIndex, scrollToItem]);

  // Translate vertical mouse-wheel movement into horizontal carousel browsing when hovering
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 4) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const handleStep = useCallback(
    (delta: -1 | 1, moveFocus = false) => {
      const next = Math.max(0, Math.min(itemCount - 1, activeIndex + delta));
      if (next !== activeIndex && onActiveIndexChange) {
        onActiveIndexChange(next);
      } else {
        scrollToItem(next);
      }
      if (moveFocus) {
        const child = trackRef.current?.children[next] as HTMLElement | undefined;
        child?.focus({ preventScroll: true });
      }
    },
    [activeIndex, itemCount, onActiveIndexChange, scrollToItem]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const insideTrack =
        typeof document !== 'undefined' &&
        Boolean(trackRef.current && document.activeElement && trackRef.current.contains(document.activeElement));

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStep(1, insideTrack);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStep(-1, insideTrack);
      } else if (e.key === 'Home') {
        e.preventDefault();
        if (onActiveIndexChange) {
          onActiveIndexChange(0);
        } else {
          scrollToItem(0);
        }
        if (insideTrack) {
          (trackRef.current?.children[0] as HTMLElement | undefined)?.focus({ preventScroll: true });
        }
      } else if (e.key === 'End') {
        e.preventDefault();
        const last = Math.max(0, itemCount - 1);
        if (onActiveIndexChange) {
          onActiveIndexChange(last);
        } else {
          scrollToItem(last);
        }
        if (insideTrack) {
          (trackRef.current?.children[last] as HTMLElement | undefined)?.focus({ preventScroll: true });
        }
      }
    },
    [handleStep, itemCount, onActiveIndexChange, scrollToItem]
  );

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // Let touch & pen use native momentum scrolling
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = trackRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    const el = trackRef.current;
    if (!state.active || !el) return;
    const dx = e.clientX - state.startX;
    if (!state.moved && Math.abs(dx) > 6) {
      state.moved = true;
      setIsDragging(true);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    }
    if (state.moved) {
      el.scrollLeft = state.startScrollLeft - dx;
    }
  }, []);

  const endMouseDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    const el = trackRef.current;
    if (!state.active) return;
    const hadMoved = state.moved;
    state.active = false;
    state.pointerId = null;
    setIsDragging(false);
    if (el && hadMoved) {
      try {
        if (el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      // Clear moved flag right after click capture cycle completes
      window.setTimeout(() => {
        dragStateRef.current.moved = false;
      }, 0);
    } else {
      dragStateRef.current.moved = false;
    }
  }, []);

  const handleClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  const showPrevArrow = activeIndex > 0 || canScrollLeft;
  const showNextArrow = activeIndex < itemCount - 1 || canScrollRight;

  return (
    <div
      className={`relative flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5 ${className}`}
      onKeyDown={handleKeyDown}
    >
      {/* Carousel Track + Edge Fades + Directional Arrows */}
      <div className="relative group/carousel">
        {/* Left Edge Fade */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-16 z-10 bg-gradient-to-r from-[#111B16]/85 via-[#111B16]/35 to-transparent transition-opacity duration-200 ${
            canScrollLeft ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Right Edge Fade (visible cue of more horizontal content) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 w-12 sm:w-20 z-10 bg-gradient-to-l from-[#111B16]/90 via-[#111B16]/40 to-transparent transition-opacity duration-200 ${
            canScrollRight ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Scrollable Horizontal Snap Track */}
        <div
          ref={trackRef}
          role="region"
          aria-roledescription="carousel"
          aria-label={ariaLabel}
          onScroll={updateScrollBounds}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endMouseDrag}
          onPointerCancel={endMouseDrag}
          onClickCapture={handleClickCapture}
          className={`flex items-stretch gap-3.5 sm:gap-5 overflow-x-auto no-scrollbar px-4 sm:px-8 lg:px-12 py-1.5 select-none ${
            isDragging ? 'cursor-grabbing snap-none' : 'cursor-grab snap-x snap-mandatory'
          } ${trackClassName}`}
        >
          {children}
        </div>

        {/* Left Directional Arrow */}
        <button
          type="button"
          onClick={() => handleStep(-1)}
          disabled={!showPrevArrow}
          aria-label={`Previous ${ariaLabel}`}
          className={`hidden sm:inline-flex items-center justify-center absolute left-2 lg:left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#18251F]/92 border border-[#F5ECDD]/20 text-[#F5ECDD] shadow-lg transition-all cursor-pointer ${UI_CONTROL.focusRing} ${
            showPrevArrow
              ? 'opacity-90 hover:opacity-100 hover:border-[#EFB342] hover:text-[#EFB342] hover:scale-105'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Right Directional Arrow */}
        <button
          type="button"
          onClick={() => handleStep(1)}
          disabled={!showNextArrow}
          aria-label={`Next ${ariaLabel}`}
          className={`hidden sm:inline-flex items-center justify-center absolute right-2 lg:right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#18251F]/92 border border-[#F5ECDD]/20 text-[#F5ECDD] shadow-lg transition-all cursor-pointer ${UI_CONTROL.focusRing} ${
            showNextArrow
              ? 'opacity-90 hover:opacity-100 hover:border-[#EFB342] hover:text-[#EFB342] hover:scale-105'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Bottom Carousel Indicator Strip (Arrows on Mobile + Progress Segments + Counter) */}
      {(showIndicators || showCounter) && itemCount > 1 && (
        <div className="px-4 sm:px-8 lg:px-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5" role="tablist" aria-label={`${ariaLabel} pages`}>
            {Array.from({ length: itemCount }).map((_, idx) => {
              const isCurrent = idx === activeIndex;
              const label = itemLabels?.[idx] ?? `Item ${idx + 1}`;
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    if (onActiveIndexChange) {
                      onActiveIndexChange(idx);
                    } else {
                      scrollToItem(idx);
                    }
                  }}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${UI_CONTROL.focusRing} ${
                    isCurrent
                      ? 'w-7 bg-[#EFB342]'
                      : 'w-2.5 bg-[#F5ECDD]/25 hover:bg-[#F5ECDD]/50'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {/* Compact Mobile Directional Arrows */}
            <div className="flex sm:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleStep(-1)}
                disabled={!showPrevArrow}
                aria-label={`Previous ${ariaLabel}`}
                className={`w-9 h-9 inline-flex items-center justify-center rounded-lg bg-[#18251F]/90 border border-[#F5ECDD]/16 text-[#F5ECDD] disabled:opacity-35 cursor-pointer ${UI_CONTROL.focusRing}`}
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleStep(1)}
                disabled={!showNextArrow}
                aria-label={`Next ${ariaLabel}`}
                className={`w-9 h-9 inline-flex items-center justify-center rounded-lg bg-[#18251F]/90 border border-[#F5ECDD]/16 text-[#F5ECDD] disabled:opacity-35 cursor-pointer ${UI_CONTROL.focusRing}`}
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {showCounter && (
              <span className={`text-xs font-semibold text-[#F5ECDD]/80 text-shadow-world ${UI_TEXT.monoNum}`}>
                {String(activeIndex + 1).padStart(2, '0')} / {String(itemCount).padStart(2, '0')}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
