"use client";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/shared/lib/datetime";
import { Button } from "@/shared/ui/button";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/shared/ui/carousel";
import type { CarouselApi } from "@/shared/ui/carousel";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { Pin } from "lucide-react";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { useSeasonalCardsQuery } from "../hooks/useSeasonalCardsQuery";
import { CHRISTMAS_CARD_DESIGN } from "../model/christmasCardDesign";
import { NEW_YEAR_WISH_CARD_DESIGN } from "../model/newYearWishCardDesign";
import { DEFAULT_SEASONAL_CARD_THEME, SEASONAL_CARD_PAGE_SIZE } from "../model/seasonalCard";
import type {
  SeasonalCard,
  SeasonalCardEventType,
  SeasonalCardPage,
  SeasonalCardTheme,
} from "../model/seasonalCard";
import { SeasonalCardGallerySkeleton } from "./SeasonalCardGallerySkeleton";
import { seasonalCardButtonClassNames } from "./seasonalCardButtonStyles";

interface SeasonalCardGalleryProps {
  eventType: SeasonalCardEventType | "all";
  page: number;
  onPageChange: (page: number) => void;
  onLoadCards: (
    eventType: SeasonalCardEventType | "all",
    page: number,
  ) => Promise<SeasonalCardPage>;
  onSelect: (card: SeasonalCard) => void;
  selectedCardId?: number;
  getScrollTop?: () => number;
  onScrollTopChange?: (scrollTop: number) => void;
  userId?: string;
  eventName?: string;
  theme?: Partial<SeasonalCardTheme>;
}

function setScrollTopImmediately(element: HTMLElement, top: number) {
  if (typeof element.scrollTo === "function") {
    element.scrollTo({ top, behavior: "instant" });
  } else {
    element.scrollTop = top;
  }
}

export function SeasonalCardGallery({
  eventType,
  page,
  onPageChange,
  onLoadCards,
  onSelect,
  selectedCardId,
  getScrollTop,
  onScrollTopChange,
  userId,
  eventName = "시즌",
  theme,
}: SeasonalCardGalleryProps) {
  const query = useSeasonalCardsQuery(onLoadCards, eventType, page);
  const [api, setApi] = useState<CarouselApi>();
  const [hasVerticalOverflow, setHasVerticalOverflow] = useState(false);
  const [openTooltipCardId, setOpenTooltipCardId] = useState<number | null>(null);
  const cardGridRef = useRef<HTMLUListElement>(null);
  const selectedCardRef = useRef<HTMLButtonElement>(null);
  const localScrollTopRef = useRef(0);
  const previousPageRef = useRef(page);
  const [startIndex] = useState(page - 1);
  const [totalCount, setTotalCount] = useState(0);
  if (query.data && query.data.totalCount !== totalCount) setTotalCount(query.data.totalCount);
  const totalPages = Math.max(page, 1, Math.ceil(totalCount / SEASONAL_CARD_PAGE_SIZE));

  useEffect(() => {
    if (!api) return;
    const onSelectPage = () => onPageChange(api.selectedScrollSnap() + 1);
    api.on("select", onSelectPage);
    return () => {
      api.off("select", onSelectPage);
    };
  }, [api, onPageChange]);

  useEffect(() => {
    if (!api) return;
    const scrollViewport = api.rootNode();

    const saveScrollPosition = () => {
      if (onScrollTopChange) onScrollTopChange(scrollViewport.scrollTop);
      else localScrollTopRef.current = scrollViewport.scrollTop;
    };
    scrollViewport.addEventListener("scroll", saveScrollPosition, { passive: true });
    return () => scrollViewport.removeEventListener("scroll", saveScrollPosition);
  }, [api, onScrollTopChange]);

  useLayoutEffect(() => {
    if (!api) return;
    const scrollViewport = api.rootNode();

    if (previousPageRef.current !== page) {
      previousPageRef.current = page;
      setScrollTopImmediately(scrollViewport, 0);
      if (onScrollTopChange) onScrollTopChange(0);
      else localScrollTopRef.current = 0;
      return;
    }

    if (query.isPending || query.isPlaceholderData || (!query.data && query.isError)) return;

    setScrollTopImmediately(scrollViewport, getScrollTop?.() ?? localScrollTopRef.current);
    if (onScrollTopChange) onScrollTopChange(scrollViewport.scrollTop);
    else localScrollTopRef.current = scrollViewport.scrollTop;
  }, [
    api,
    getScrollTop,
    onScrollTopChange,
    page,
    query.data,
    query.isError,
    query.isPending,
    query.isPlaceholderData,
  ]);

  useEffect(() => {
    selectedCardRef.current?.focus({ preventScroll: true });
  }, [api, selectedCardId]);

  useEffect(() => {
    const cardGrid = cardGridRef.current;
    const scrollViewport = cardGrid?.closest<HTMLElement>('[data-slot="carousel-content"]');
    if (!cardGrid || !scrollViewport) return;

    const observer = new ResizeObserver(() => {
      setHasVerticalOverflow(scrollViewport.scrollHeight > scrollViewport.clientHeight);
    });
    observer.observe(scrollViewport);
    observer.observe(cardGrid);

    return () => observer.disconnect();
  }, [page, query.data?.cards.length]);

  return (
    <Carousel
      aria-label={`${eventName} 카드 목록`}
      className="flex h-full min-h-0 flex-1 flex-col"
      opts={{ startIndex, loop: false }}
      setApi={setApi}
    >
      <CarouselContent>
        {Array.from({ length: totalPages }, (_, index) => (
          <CarouselItem
            key={index}
            aria-label={`${index + 1}페이지`}
            className={cn(
              "min-h-[117.75rem] sm:min-h-[58.5rem] lg:min-h-[38.75rem]",
              query.data?.cards.length === 0 && "flex flex-col",
            )}
            inert={index + 1 !== page}
          >
            {index + 1 !== page ? null : query.isPending || query.isPlaceholderData ? (
              <SeasonalCardGallerySkeleton />
            ) : query.isError ? (
              <div className="flex min-h-64 flex-col items-center justify-center gap-4">
                <p className="text-sm text-[var(--seasonal-card-text)]" role="alert">
                  카드를 불러오지 못했어요.
                </p>
                <Button
                  className={`font-display w-32 ${seasonalCardButtonClassNames.secondary}`}
                  onClick={() => void query.refetch()}
                  type="button"
                  variant="outline"
                >
                  다시 시도
                </Button>
              </div>
            ) : query.data.cards.length === 0 ? (
              <p
                className="flex min-h-64 flex-1 items-center justify-center text-base text-[var(--seasonal-card-text)]"
                role="status"
              >
                아직 작성된 카드가 없어요.
              </p>
            ) : (
              <ul
                ref={cardGridRef}
                className={cn(
                  "grid grid-cols-1 grid-rows-[repeat(6,minmax(19rem,auto))] gap-3 pt-1 pb-3 pl-1 pr-1 sm:grid-cols-2 sm:grid-rows-[repeat(3,minmax(19rem,auto))] lg:grid-cols-3 lg:grid-rows-[repeat(2,minmax(19rem,auto))]",
                  hasVerticalOverflow && "pr-2",
                )}
              >
                {query.data.cards.map((card) => {
                  const isOwnedCard = Boolean(userId && card.user_id === userId);
                  const cardPresentation =
                    card.event_type === "newyear"
                      ? NEW_YEAR_WISH_CARD_DESIGN
                      : CHRISTMAS_CARD_DESIGN;
                  const cardTheme = {
                    ...DEFAULT_SEASONAL_CARD_THEME,
                    ...cardPresentation.theme,
                    ...(card.event_type === eventType ? theme : undefined),
                  };
                  const cardButton = (
                    <button
                      data-owned-card={isOwnedCard ? "true" : undefined}
                      ref={card.id === selectedCardId ? selectedCardRef : undefined}
                      aria-label={`${card.nickname}님의 카드 보기${isOwnedCard ? ", 내가 작성한 카드" : ""}`}
                      className={cn(
                        `relative isolate flex h-full min-h-76 w-full cursor-pointer
                        flex-col gap-4 overflow-visible rounded-xl
                        border border-[#e6d3b4]
                        p-4 text-left text-[var(--seasonal-card-text)]
                        shadow-[0_2px_8px_rgba(113,59,32,0.08)]
                        transition-[background-color,border-color,box-shadow]
                        duration-300 ease-out
                        hover:border-[#c8a88b]
                        hover:shadow-[inset_0_0_18px_rgba(255,255,255,0.55),0_4px_18px_rgba(113,59,32,0.16)]
                        active:scale-[0.99]
                        before:pointer-events-none before:absolute before:inset-0
                        before:-z-10 before:rounded-[inherit]
                        seasonal-card-tile
                        before:opacity-20
                        focus-visible:outline-2
                        focus-visible:outline-offset-2
                        focus-visible:outline-[#dda65a]`,
                        isOwnedCard &&
                          "border-[#c98b65] bg-[#fff2e4] hover:border-[#a56b48] hover:bg-[#f9e3cc]",
                        card.event_type === "newyear"
                          ? "bg-[#fbddea] hover:bg-[#f5d5e2] before:bg-[length:100%_auto] before:bg-no-repeat before:bg-center"
                          : "bg-transparent hover:bg-[#fbefdc] before:bg-[length:512px_512px] before:bg-repeat",
                      )}
                      style={
                        {
                          "--seasonal-card-background-image": `url("${cardTheme.cardBackgroundImage}")`,
                          "--seasonal-card-accent": cardTheme.accent,
                          "--seasonal-card-accent-hover": cardTheme.accentHover,
                          "--seasonal-card-text": cardTheme.text,
                          "--seasonal-card-text-strong": cardTheme.textStrong,
                          "--seasonal-card-text-secondary": cardTheme.textSecondary,
                        } as CSSProperties
                      }
                      onClick={() => onSelect(card)}
                      onFocus={(event) => {
                        if (isOwnedCard && event.currentTarget.matches(":focus-visible")) {
                          setOpenTooltipCardId(card.id);
                        }
                      }}
                      onBlur={() => {
                        if (openTooltipCardId === card.id) setOpenTooltipCardId(null);
                      }}
                      type="button"
                    >
                      <span className="relative z-10 flex-1 whitespace-pre-wrap break-words bg-[repeating-linear-gradient(to_bottom,transparent_0_calc(1.625rem-1px),rgb(113_59_32_/_16%)_calc(1.625rem-1px)_1.625rem)]">
                        <span className="line-clamp-7 text-base leading-[1.625rem] sm:text-sm lg:text-base">
                          {card.content}
                        </span>
                      </span>
                      <span className="relative z-10 flex flex-col gap-1 text-sm text-[var(--seasonal-card-text-secondary)]">
                        <span className="truncate text-right font-medium">
                          From. {card.nickname}
                        </span>
                        <time className="text-right text-xs" dateTime={card.created_at}>
                          {formatShortDate(card.created_at)}
                        </time>
                      </span>
                      {isOwnedCard ? (
                        <Tooltip
                          open={openTooltipCardId === card.id}
                          onOpenChange={(open) => setOpenTooltipCardId(open ? card.id : null)}
                        >
                          <TooltipTrigger asChild>
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -right-1 z-20"
                              data-owned-pin
                            >
                              <Pin
                                aria-hidden="true"
                                className="size-5 rotate-[25deg] fill-[var(--seasonal-card-accent)] text-[var(--seasonal-card-accent-hover)] drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)]"
                                strokeWidth={1.8}
                              />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent
                            align="end"
                            arrowClassName="-translate-x-2.5 -translate-y-px fill-[var(--seasonal-card-text-secondary)]"
                            className="border border-[var(--seasonal-card-text-strong)] bg-[var(--seasonal-card-text-secondary)] text-[#fff8ee]"
                            style={
                              {
                                "--seasonal-card-text-secondary": cardTheme.textSecondary,
                                "--seasonal-card-text-strong": cardTheme.textStrong,
                              } as CSSProperties
                            }
                            side="top"
                            sideOffset={6}
                          >
                            내가 작성한 카드
                          </TooltipContent>
                        </Tooltip>
                      ) : null}
                    </button>
                  );

                  return <li key={card.id}>{cardButton}</li>;
                })}
              </ul>
            )}
          </CarouselItem>
        ))}
      </CarouselContent>
      <nav
        aria-label="카드 목록 페이지"
        className="mt-auto flex items-center justify-center gap-4 pt-4"
      >
        <CarouselPrevious
          aria-label="이전 페이지"
          className="static translate-y-0 rounded-lg border-[var(--seasonal-card-text-secondary)] bg-[#fff8ee] text-[var(--seasonal-card-text-secondary)] shadow-xs hover:bg-[#f7e7cf] hover:text-[var(--seasonal-card-text-strong)] focus-visible:border-[var(--seasonal-card-text-secondary)] focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]"
        />
        <p aria-live="polite" className="text-sm tabular-nums text-[var(--seasonal-card-text)]">
          {page} / {totalPages}
        </p>
        <CarouselNext
          aria-label="다음 페이지"
          className="static translate-y-0 rounded-lg border-[var(--seasonal-card-text-secondary)] bg-[#fff8ee] text-[var(--seasonal-card-text-secondary)] shadow-xs hover:bg-[#f7e7cf] hover:text-[var(--seasonal-card-text-strong)] focus-visible:border-[var(--seasonal-card-text-secondary)] focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]"
        />
      </nav>
    </Carousel>
  );
}
