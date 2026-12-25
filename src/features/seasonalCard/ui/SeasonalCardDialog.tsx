"use client";

import { cn } from "@/lib/utils";
import { formatDateTimeWithoutSeconds } from "@/shared/lib/datetime";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { ArrowLeft, List, Pencil, Sparkle, X } from "lucide-react";

import { useCallback, useId, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";

import Image from "next/image";

import { useCardMenuPosition } from "../hooks/useCardMenuPosition";
import { useSeasonalCardLimitStatus } from "../hooks/useSeasonalCardLimitStatus";
import type {
  SeasonalCard,
  SeasonalCardEventType,
  SeasonalCardPage,
  SeasonalCardPresentation,
} from "../model/seasonalCard";
import { DEFAULT_SEASONAL_CARD_THEME } from "../model/seasonalCard";
import { getSeasonalCardLimitReason, getSeasonalCardWriteBlock } from "../model/seasonalCardLimit";
import type { SeasonalCardLimitStatus } from "../model/seasonalCardLimit";
import { SeasonalCardFace } from "./SeasonalCardFace";
import { SeasonalCardForm } from "./SeasonalCardForm";
import { SeasonalCardGallery } from "./SeasonalCardGallery";
import { SeasonalCardLimitNotice } from "./SeasonalCardLimitNotice";
import {
  newYearSeasonalCardButtonClassNames,
  seasonalCardButtonClassNames,
} from "./seasonalCardButtonStyles";

interface SeasonalCardDialogProps {
  open: boolean;
  position: { x: number; y: number } | null;
  boundaryRef: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  onViewList?: () => void;
  onReplayOpening?: () => void;
  nickname?: string;
  onSubmit?: (nickname: string, message: string) => Promise<void | SeasonalCard>;
  onLoadCards?: (page: number) => Promise<SeasonalCardPage>;
  /** 작성 가능 여부 조회. 없으면 작성하기 버튼을 막지 않고 저장 결과로만 제한을 안내한다. */
  onLoadLimitStatus?: () => Promise<SeasonalCardLimitStatus>;
  userId?: string;
  eventType: SeasonalCardEventType;
  presentation: SeasonalCardPresentation;
  primaryButtonClassName?: string;
  secondaryButtonClassName?: string;
}

export function SeasonalCardDialog({
  open,
  position,
  boundaryRef,
  onOpenChange,
  onViewList,
  onReplayOpening,
  nickname = "",
  onSubmit,
  onLoadCards,
  onLoadLimitStatus,
  userId,
  eventType,
  presentation,
  primaryButtonClassName,
  secondaryButtonClassName,
}: SeasonalCardDialogProps) {
  const primaryButtonClass = primaryButtonClassName ?? seasonalCardButtonClassNames.primary;
  const secondaryButtonClass = secondaryButtonClassName ?? seasonalCardButtonClassNames.secondary;
  const theme = { ...DEFAULT_SEASONAL_CARD_THEME, ...presentation.theme };
  const themeStyle = {
    "--seasonal-card-background-image": `url("${theme.cardBackgroundImage}")`,
    "--seasonal-card-accent": theme.accent,
    "--seasonal-card-accent-hover": theme.accentHover,
    "--seasonal-card-text": theme.text,
    "--seasonal-card-text-strong": theme.textStrong,
    "--seasonal-card-text-secondary": theme.textSecondary,
    "--seasonal-card-paper": theme.paper,
    "--seasonal-card-paper-secondary": theme.paperSecondary,
    "--seasonal-card-paper-hover": theme.paperHover,
    "--seasonal-card-paper-line": theme.paperLine,
  } as CSSProperties;
  const [screen, setScreen] = useState<"menu" | "writing" | "complete" | "list" | "detail">("menu");
  const [selectedCard, setSelectedCard] = useState<SeasonalCard | null>(null);
  const [page, setPage] = useState(1);
  const galleryScrollTopRef = useRef(0);
  const getGalleryScrollTop = useCallback(() => galleryScrollTopRef.current, []);
  const saveGalleryScrollTop = useCallback((scrollTop: number) => {
    galleryScrollTopRef.current = scrollTop;
  }, []);
  const requestVersion = useRef(0);
  const limitStatus = useSeasonalCardLimitStatus(
    onLoadLimitStatus,
    ["seasonalCards", eventType, "limitStatus", userId],
    open,
  );
  // 5장·3,000장·조회 실패는 작성 화면 진입부터 막는다. 작성 간격은 작성 화면에서 남은 시간으로 안내한다.
  const writeBlock = getSeasonalCardWriteBlock(limitStatus.state);
  const writeNoticeId = useId();
  const renderWriteNotice = (className: string) =>
    writeBlock.message ? (
      <SeasonalCardLimitNotice
        className={className}
        id={writeNoticeId}
        message={writeBlock.message}
      />
    ) : null;
  const isFullScreen = screen !== "menu";
  const isFormScreen = screen === "writing" || screen === "complete";
  const menuRef = useRef<HTMLDivElement>(null);
  const menuLayout = useCardMenuPosition({
    active: open && !isFullScreen,
    boundaryRef,
    contentRef: menuRef,
    anchor: position,
  });
  const handleViewList = () => {
    setScreen("list");
    onViewList?.();
  };
  const closeDialog = () => {
    requestVersion.current += 1;
    setScreen("menu");
    setSelectedCard(null);
    setPage(1);
    galleryScrollTopRef.current = 0;
    onOpenChange(false);
  };
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) closeDialog();
    else onOpenChange(true);
  };
  const fullScreenTitle =
    screen === "detail"
      ? "카드 상세 보기"
      : screen === "complete"
        ? "카드 작성 완료"
        : isFormScreen
          ? "카드 작성하기"
          : screen === "list"
            ? `${presentation.eventName} 카드 목록`
            : `${presentation.eventName} 카드`;
  const fullScreenDescription = (
    <DialogDescription className="sr-only">
      {screen === "detail"
        ? `${selectedCard?.nickname}님이 남긴 카드입니다.`
        : screen === "complete"
          ? `${presentation.eventName} 카드 작성을 완료했어요.`
          : isFormScreen
            ? `닉네임과 메시지를 입력해 ${presentation.eventName} 카드를 작성하세요.`
            : screen === "list"
              ? `${presentation.eventName} 카드 목록을 확인하세요.`
              : "방명록 메뉴를 선택하세요."}
    </DialogDescription>
  );
  const dialogHeader = isFullScreen ? (
    <DialogHeader className="relative min-h-14 w-full shrink-0 justify-center border-b border-[var(--seasonal-card-paper-line)] bg-[var(--seasonal-card-paper-secondary)] px-14 py-3 sm:text-center">
      <DialogTitle className="font-display flex items-center justify-center gap-1.5 text-[19px] font-bold whitespace-nowrap text-[var(--seasonal-card-text-strong)]">
        <Sparkle aria-hidden="true" className="size-3.5 shrink-0 text-[#dda65a]" />
        {fullScreenTitle}
        <Sparkle aria-hidden="true" className="size-3.5 shrink-0 text-[#dda65a]" />
      </DialogTitle>
      {fullScreenDescription}
      <DialogClose asChild>
        <Button
          aria-label="닫기"
          className="absolute top-1/2 right-2 size-10 -translate-y-1/2 cursor-pointer text-[var(--seasonal-card-text-secondary)] hover:bg-transparent hover:text-[var(--seasonal-card-text-strong)] focus-visible:ring-2 focus-visible:ring-[#dda65a] [&_svg]:size-5!"
          size="icon"
          type="button"
          variant="ghost"
        >
          <X aria-hidden="true" />
        </Button>
      </DialogClose>
    </DialogHeader>
  ) : (
    <DialogHeader className="shrink-0 items-center gap-2 px-12 pt-6 sm:text-center">
      <DialogTitle className="font-display flex items-center gap-1.5 text-[19px] font-bold whitespace-nowrap text-[var(--seasonal-card-text-strong)]">
        <Sparkle aria-hidden="true" className="size-3.5 shrink-0 text-[#dda65a]" />
        {presentation.eventName} 카드
        <Sparkle aria-hidden="true" className="size-3.5 shrink-0 text-[#dda65a]" />
      </DialogTitle>
      <DialogDescription className="text-base leading-snug text-balance break-keep text-[var(--seasonal-card-text-secondary)]">
        {presentation.menuDescription}
      </DialogDescription>
    </DialogHeader>
  );

  const screenContent =
    screen === "menu" ? (
      <div className="flex flex-col items-center gap-1.5 px-5 pb-5" key="menu">
        <Image
          alt=""
          className={cn(
            "h-48 max-h-[25dvh]",
            presentation.menuImageFit === "contain" ? "w-64 max-w-full object-contain" : "w-auto",
          )}
          height={presentation.menuImageHeight}
          src={presentation.menuImage}
          width={presentation.menuImageWidth}
        />
        <DialogFooter className="font-display w-full flex-row flex-wrap gap-2 sm:justify-center">
          <Button
            className={cn(
              "h-12 min-w-28 flex-1 cursor-pointer gap-1.5 rounded-lg font-bold border border-transparent bg-[var(--seasonal-card-accent)] text-[13px] text-white shadow-xs hover:bg-[var(--seasonal-card-accent-hover)] focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]",
              eventType === "newyear" && newYearSeasonalCardButtonClassNames.primaryColor,
              eventType === "newyear" && newYearSeasonalCardButtonClassNames.primaryDisabled,
            )}
            aria-describedby={writeBlock.message ? writeNoticeId : undefined}
            data-primary="true"
            disabled={writeBlock.isBlocked}
            onClick={() => setScreen("writing")}
            type="button"
          >
            <Pencil aria-hidden="true" /> 작성하기
          </Button>
          <Button
            className="h-12 min-w-28 flex-1 cursor-pointer gap-1.5 rounded-lg font-bold border border-[var(--seasonal-card-text-secondary)] bg-[var(--seasonal-card-paper)] text-[13px] text-[var(--seasonal-card-text-secondary)] shadow-xs hover:bg-[var(--seasonal-card-paper-hover)] hover:text-[var(--seasonal-card-text-strong)] focus-visible:border-[var(--seasonal-card-text-secondary)] focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--seasonal-card-paper)]"
            onClick={handleViewList}
            type="button"
            variant="outline"
          >
            <List aria-hidden="true" /> 목록 보기
          </Button>
        </DialogFooter>
        {renderWriteNotice("w-full justify-center text-center")}
        {onReplayOpening ? (
          <Button
            className="font-display h-auto min-h-8 cursor-pointer px-2 py-1 text-xs text-[var(--seasonal-card-text-secondary)] underline-offset-4 hover:bg-transparent hover:text-[var(--seasonal-card-text-strong)] hover:underline focus-visible:ring-2 focus-visible:ring-[#dda65a]"
            onClick={onReplayOpening}
            type="button"
            variant="ghost"
          >
            새해 영상 다시 보기
          </Button>
        ) : null}
      </div>
    ) : isFormScreen ? (
      <div
        className={`seasonal-card-scrollbar flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto px-3 pt-3 pb-4 sm:px-5 ${screen === "writing" ? "[scrollbar-gutter:stable]" : ""}`}
        data-card-writing-content
        key="writing"
      >
        <SeasonalCardForm
          nickname={nickname}
          presentation={presentation}
          primaryButtonClassName={primaryButtonClass}
          secondaryButtonClassName={secondaryButtonClass}
          onBack={() => {
            requestVersion.current += 1;
            setScreen("list");
          }}
          onClose={closeDialog}
          limitStatus={limitStatus.state}
          onComplete={() => setScreen("complete")}
          onSubmit={
            onSubmit
              ? async (nickname, message) => {
                  const version = requestVersion.current;
                  try {
                    const card = await onSubmit(nickname, message);
                    return version === requestVersion.current ? card : undefined;
                  } catch (error) {
                    // 조회 뒤 상태가 바뀌어 트리거가 거부했다. 안내를 DB 기준으로 맞춘 뒤 실패를 전달한다.
                    if (onLoadLimitStatus && getSeasonalCardLimitReason(error)) {
                      await limitStatus.refetch();
                    }
                    throw error;
                  }
                }
              : undefined
          }
          onViewList={handleViewList}
        />
      </div>
    ) : screen === "detail" && selectedCard ? (
      <div
        className="seasonal-card-scrollbar flex min-h-0 flex-col gap-3 overflow-y-auto p-6 [scrollbar-gutter:stable] sm:gap-4"
        key="detail"
      >
        <div className="shrink-0">
          <SeasonalCardFace message={selectedCard.content} presentation={presentation} />
        </div>
        <p className="shrink-0 border-b border-[#c8a88b] px-1 py-1 text-sm text-[var(--seasonal-card-text)] sm:px-0 sm:pt-0 sm:pb-2">
          From. {selectedCard.nickname}
        </p>
        <div className="flex shrink-0 flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <time
            className="min-w-0 text-xs text-[var(--seasonal-card-text)]"
            dateTime={selectedCard.created_at}
          >
            {formatDateTimeWithoutSeconds(selectedCard.created_at)}
          </time>
          <Button
            className={`font-display w-full shrink-0 sm:w-32 ${secondaryButtonClass}`}
            onClick={() => setScreen("list")}
            type="button"
            variant="outline"
          >
            <List aria-hidden="true" /> 목록 보기
          </Button>
        </div>
      </div>
    ) : screen === "list" ? (
      <div className="flex min-h-0 w-full flex-1 flex-col gap-4 p-6" key="list">
        {onLoadCards ? (
          <div className="seasonal-card-scrollbar min-h-0 flex-1 overflow-hidden">
            <SeasonalCardGallery
              eventType={eventType}
              theme={theme}
              userId={userId}
              onLoadCards={onLoadCards}
              onPageChange={setPage}
              getScrollTop={getGalleryScrollTop}
              onScrollTopChange={saveGalleryScrollTop}
              onSelect={(card) => {
                setSelectedCard(card);
                setScreen("detail");
              }}
              page={page}
              selectedCardId={selectedCard?.id}
              eventName={presentation.eventName}
            />
          </div>
        ) : (
          <>
            <p className="font-display text-lg font-semibold text-[var(--seasonal-card-text-strong)]">
              아직 카드 목록을 준비하고 있어요.
            </p>
            <p className="text-sm text-[var(--seasonal-card-text-secondary)]">
              카드가 모이면 이곳에서 확인할 수 있어요.
            </p>
          </>
        )}
        {/* 안내 문구는 버튼 왼쪽에 함께 우측 정렬하고, 좁은 화면에서는 버튼 위에 둔다. */}
        <DialogFooter className="w-full shrink-0 flex-col justify-center sm:flex-row sm:items-center sm:gap-3">
          {renderWriteNotice("min-w-0 justify-center text-center sm:justify-end sm:text-right")}
          <Button
            aria-describedby={writeBlock.message ? writeNoticeId : undefined}
            className={`font-display w-full sm:w-32 ${primaryButtonClass}`}
            disabled={writeBlock.isBlocked}
            onClick={() => setScreen("writing")}
            type="button"
          >
            <Pencil aria-hidden="true" /> 카드 작성하기
          </Button>
        </DialogFooter>
      </div>
    ) : (
      <div
        className="flex w-full flex-1 flex-col items-center justify-center gap-4 p-6 text-center"
        key="complete"
      >
        <p className="font-display text-lg font-semibold">아직 카드 목록을 준비하고 있어요.</p>
        <p className="text-sm text-slate-600">카드가 모이면 이곳에서 확인할 수 있어요.</p>
        <Button
          className="font-display cursor-pointer border-[#bfd0dd] bg-white text-slate-700 hover:bg-[#f5f9fc]"
          onClick={() => setScreen("menu")}
          type="button"
          variant="outline"
        >
          <ArrowLeft aria-hidden="true" /> 돌아가기
        </Button>
      </div>
    );

  return (
    <Dialog modal={isFullScreen} open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={`${
          isFullScreen
            ? "!top-0 !left-0 !h-dvh !max-h-dvh !w-screen !max-w-none !translate-x-0 !translate-y-0 !gap-0 !overflow-visible !rounded-none !border-0 !bg-transparent !p-0 !shadow-none !pointer-events-none sm:!max-w-none"
            : "z-40 w-76 gap-1.5 overflow-hidden outline-none rounded-2xl border-2 border-[var(--seasonal-card-text-secondary)] bg-[var(--seasonal-card-paper)] bg-linear-to-b from-[var(--seasonal-card-paper)] to-[var(--seasonal-card-paper-secondary)] p-0 shadow-lg sm:max-w-76 [&_[data-slot=dialog-close]]:text-[var(--seasonal-card-text-secondary)] [&_[data-slot=dialog-close]]:hover:bg-[var(--seasonal-card-paper)]"
        } text-slate-800 ${
          isFullScreen
            ? ""
            : "[&_[data-slot=dialog-close]]:top-1 [&_[data-slot=dialog-close]]:right-1 [&_[data-slot=dialog-close]]:p-1"
        } ${
          !isFullScreen
            ? `seasonal-card-menu-scrollbar translate-x-0 translate-y-0 overflow-y-auto transition-none [&_[data-slot=dialog-close]]:top-2 [&_[data-slot=dialog-close]]:right-2 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:size-10 [&_[data-slot=dialog-close]]:place-items-center [&_[data-slot=dialog-close]]:p-0 [&_[data-slot=dialog-close]_svg]:!size-5 ${menuLayout.ready ? "" : "!animate-none"}`
            : ""
        } ${
          !isFullScreen
            ? "origin-center data-[state=open]:[--tw-enter-translate-x:0] data-[state=open]:[--tw-enter-translate-y:0.5rem] data-[state=closed]:[--tw-exit-translate-x:0] data-[state=closed]:[--tw-exit-translate-y:0.5rem]"
            : ""
        }`}
        ref={menuRef}
        onOpenAutoFocus={(event) => {
          // 트리 클릭 후 첫 버튼에 스크립트 포커스가 가면 :focus-visible 링이 항상 보이므로 메뉴는 컨테이너에 포커스한다.
          if (isFullScreen) return;
          event.preventDefault();
          menuRef.current?.focus();
        }}
        onKeyDownCapture={(event) => {
          if (!isFullScreen || event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          closeDialog();
        }}
        showCloseButton={!isFullScreen}
        showOverlay={isFullScreen}
        style={
          isFullScreen
            ? themeStyle
            : {
                ...themeStyle,
                ...menuLayout.style,
                visibility: menuLayout.ready ? "visible" : "hidden",
              }
        }
      >
        {isFullScreen ? (
          <div className="pointer-events-none flex h-dvh w-full min-w-0 items-center justify-center p-4 sm:p-8">
            <section
              className={`pointer-events-auto flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border-2 border-[var(--seasonal-card-text-secondary)] bg-[var(--seasonal-card-paper)] shadow-lg sm:max-h-[calc(100dvh-4rem)] ${
                screen === "writing"
                  ? // 16:9 편지지가 화면 높이 안에 들어오도록 너비를 제한한다.
                    // 17rem: 헤더·여백·닉네임·안내·버튼 높이, 5rem: 편지지 외 가로 여백.
                    // 최소 65rem: xl 메시지 입력 영역(고정 px 높이)이 편지지 안에 머무는 하한.
                    "max-w-[min(72rem,calc((100dvh-21rem)*16/9+5rem))] min-w-[min(100%,65rem)]"
                  : screen === "list"
                    ? "h-[min(calc(100dvh-2rem),53.56rem)] max-w-6xl sm:h-[min(calc(100dvh-4rem),53.56rem)]"
                    : screen === "detail"
                      ? // 작성 화면과 같은 방식. 14rem: 헤더·여백·작성자·날짜·버튼 높이, 4rem: 편지지 외 가로 여백.
                        "max-w-[min(72rem,calc((100dvh-18rem)*16/9+4rem))] min-w-[min(100%,65rem)]"
                      : screen === "complete"
                        ? "max-w-md"
                        : "max-w-6xl"
              }`}
            >
              {dialogHeader}
              {screenContent}
            </section>
          </div>
        ) : (
          <>
            {dialogHeader}
            {screenContent}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
