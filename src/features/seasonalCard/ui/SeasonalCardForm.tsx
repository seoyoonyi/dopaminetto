"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { CircleAlert, List, Pencil, Send } from "lucide-react";

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";

import Image from "next/image";

import { useRemainingSeconds } from "../hooks/useRemainingSeconds";
import type { SeasonalCard, SeasonalCardPresentation } from "../model/seasonalCard";
import {
  getSeasonalCardLimitMessage,
  getSeasonalCardLimitReason,
  getSeasonalCardRetryMessage,
  getSeasonalCardWriteBlock,
} from "../model/seasonalCardLimit";
import type { SeasonalCardLimitState } from "../model/seasonalCardLimit";
import {
  SEASONAL_CARD_MESSAGE_MAX_LENGTH,
  SEASONAL_CARD_MESSAGE_MAX_LINES,
  SEASONAL_CARD_NICKNAME_MAX_LENGTH,
  validateSeasonalCardMessage,
} from "../model/seasonalCardMessage";
import { SeasonalCardFace, measureSeasonalCardMessage } from "./SeasonalCardFace";
import {
  SeasonalCardLimitNotice,
  seasonalCardAlertTextClassName as alertTextClassName,
} from "./SeasonalCardLimitNotice";

const alertIcon = <CircleAlert aria-hidden="true" className="mt-0.5 size-3 shrink-0" />;
// 최대치 도달은 정상, 실제 초과(한글 조합 중)만 강조한다.
const overLimitCounterClassName = "bg-[#f8e0dc] text-[#b4232c]";

interface SeasonalCardFormProps {
  nickname: string;
  presentation: SeasonalCardPresentation;
  primaryButtonClassName: string;
  secondaryButtonClassName: string;
  onSubmit?: (nickname: string, message: string) => Promise<void | SeasonalCard>;
  onViewList: () => void;
  onBack: () => void;
  onClose: () => void;
  onComplete: () => void;
  /** 작성 가능 여부 조회 상태. 없으면 조회 없이 저장 결과로만 제한을 안내한다. */
  limitStatus?: SeasonalCardLimitState;
}

export function SeasonalCardForm({
  nickname: initialNickname,
  presentation,
  primaryButtonClassName,
  secondaryButtonClassName,
  onSubmit,
  onViewList,
  onBack,
  onClose,
  onComplete,
  limitStatus,
}: SeasonalCardFormProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [message, setMessage] = useState("");
  const [messageCount, setMessageCount] = useState(0);
  const [messageExceedsLimits, setMessageExceedsLimits] = useState(false);
  // 경고는 유효한 입력으로 돌아올 때까지 유지한다.
  const [limitFeedback, setLimitFeedback] = useState<"characters" | "lines" | "paste" | null>(null);
  const [compositionDraft, setCompositionDraft] = useState<string | null>(null);
  const composing = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isComplete, setIsComplete] = useState(false);
  const submitLock = useRef(false);
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const limitNoticeId = useId();
  const writeBlock = getSeasonalCardWriteBlock(limitStatus);
  const remainingSeconds = useRemainingSeconds(
    limitStatus?.status === "ready" && limitStatus.reason === "CARD_RATE_LIMIT"
      ? limitStatus.availableAt
      : null,
  );
  // 5장·3,000장·조회 실패 안내가 남은 시간보다 우선한다. 대기가 끝나도 다른 제한이 있으면 막힌 채로 둔다.
  // 남은 시간을 재는 중(null)이면 문구 없이 막아 이전 값으로 일찍 열리지 않게 한다.
  const limitMessage =
    writeBlock.message ?? (remainingSeconds ? getSeasonalCardRetryMessage(remainingSeconds) : null);
  const isLimitBlocked = writeBlock.isBlocked || remainingSeconds !== 0;
  const normalizedNickname = nickname.trim();
  // 조합 중인 마지막 글자까지 포함한 입력값으로 버튼 활성화를 판단한다.
  const { isValid } = validateSeasonalCardMessage(compositionDraft ?? message);
  const canSubmit =
    Boolean(onSubmit) &&
    normalizedNickname.length > 0 &&
    normalizedNickname.length <= SEASONAL_CARD_NICKNAME_MAX_LENGTH &&
    isValid &&
    !messageExceedsLimits &&
    !isSubmitting &&
    !isLimitBlocked;
  const limitFeedbackMessage =
    limitFeedback === "paste"
      ? "제한에 맞춰 일부 내용만 붙여넣었어요."
      : limitFeedback === "characters"
        ? `최대 ${SEASONAL_CARD_MESSAGE_MAX_LENGTH}자까지 작성할 수 있어요.`
        : limitFeedback === "lines"
          ? `좁은 화면에서도 읽을 수 있도록 최대 ${SEASONAL_CARD_MESSAGE_MAX_LINES}줄로 제한해요.`
          : "";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !onSubmit || submitLock.current) return;

    const field = event.currentTarget.elements.namedItem("seasonal-card-message");
    if (!(field instanceof HTMLTextAreaElement)) return;
    // 클릭이 입력창 blur보다 먼저 도착해도 blur로 조합을 확정한 뒤 확정값만 저장한다.
    if (composing.current) field.blur();
    if (composing.current) return;

    const { normalizedMessage, isValid: isFinalMessageValid } = validateSeasonalCardMessage(
      field.value,
    );
    if (!isFinalMessageValid) return;
    if (measureSeasonalCardMessage(field, field.value).exceedsLimits) {
      setError("카드 안에 들어가도록 메시지를 줄여 주세요.");
      return;
    }

    submitLock.current = true;
    setIsSubmitting(true);
    setError("");
    try {
      await onSubmit(normalizedNickname, normalizedMessage);
      setIsComplete(true);
      if (isMounted.current) onComplete();
    } catch (error) {
      // 상태 조회를 쓰면 Dialog가 거부 직후 다시 조회한 상태가 안내(남은 시간 등)를 대신한다.
      if (limitStatus && getSeasonalCardLimitReason(error)) {
        setError("");
      } else {
        setError(
          getSeasonalCardLimitMessage(error) ?? "카드를 저장하지 못했어요. 다시 시도해 주세요.",
        );
      }
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  if (isComplete) {
    return (
      <div className="flex flex-col items-center gap-6 px-3 pt-5 pb-3">
        <div className="flex flex-col items-center gap-6">
          <Image
            alt=""
            className="mt-2 h-auto w-32"
            height={presentation.completionImageHeight}
            sizes="128px"
            src={presentation.completionImage}
            width={presentation.completionImageWidth}
          />
          <div className="flex flex-col items-center gap-1 text-center" role="status">
            <p className="font-display text-lg font-bold text-[var(--seasonal-card-text-strong)]">
              {presentation.completionTitle}
            </p>
            <p className="text-sm text-balance break-keep text-[var(--seasonal-card-text-secondary)]">
              {presentation.completionDescription}
            </p>
          </div>
        </div>
        <div className="flex justify-between gap-2">
          <Button
            className={`font-display w-32 ${primaryButtonClassName}`}
            onClick={onViewList}
            type="button"
          >
            <List aria-hidden="true" /> 목록 보기
          </Button>
          <Button
            className={`font-display w-32 ${secondaryButtonClassName}`}
            onClick={onClose}
            type="button"
            variant="outline"
          >
            닫기
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex w-full flex-col gap-3 p-3"
      onKeyDown={(event) => {
        // 닉네임 한글 조합을 확정하는 Enter가 암시적 제출로 이어지지 않게 한다.
        if (
          event.key === "Enter" &&
          event.target instanceof HTMLInputElement &&
          (event.nativeEvent.isComposing || event.keyCode === 229)
        ) {
          event.preventDefault();
        }
      }}
      onSubmit={handleSubmit}
    >
      <SeasonalCardFace
        editable
        inputId="seasonal-card-message"
        message={message}
        presentation={presentation}
        onMessageCountChange={(count, _lineCount, exceedsLimits) => {
          setMessageCount(count);
          setMessageExceedsLimits(exceedsLimits);
        }}
        onLimitFeedbackChange={setLimitFeedback}
        onComposingChange={(value) => {
          composing.current = value;
        }}
        onCompositionDraftChange={setCompositionDraft}
        onMessageChange={(value) => {
          setMessage(value);
          setLimitFeedback(null);
        }}
      />
      <div className="flex shrink-0 flex-col gap-1">
        {/* 포커스 표시는 ring 대신 편지지 밑줄 색으로 대신하며, 두께가 같아 레이아웃이 밀리지 않는다. */}
        <div className="group flex items-center gap-1 border-b border-[#c8a88b] px-1 py-1 text-sm text-[var(--seasonal-card-text)] transition-colors focus-within:border-[var(--seasonal-card-text-strong)]">
          <label className="shrink-0 font-serif italic" htmlFor="seasonal-card-nickname">
            From.
          </label>
          <Input
            autoComplete="off"
            className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-1 py-0 text-sm text-[var(--seasonal-card-text)] caret-[var(--seasonal-card-text-secondary)] shadow-none selection:bg-[#f3e2c7] selection:text-[var(--seasonal-card-text-strong)] focus-visible:ring-0"
            id="seasonal-card-nickname"
            maxLength={SEASONAL_CARD_NICKNAME_MAX_LENGTH}
            onChange={(event) => setNickname(event.target.value)}
            // 한글 조합 중에는 maxLength가 적용되지 않아 13자가 남을 수 있으므로 조합이 끝나면 자른다.
            onCompositionEnd={(event) =>
              setNickname(event.currentTarget.value.slice(0, SEASONAL_CARD_NICKNAME_MAX_LENGTH))
            }
            value={nickname}
          />
          {/* 수정 안내와 글자 수를 같은 칸에 겹쳐 포커스 전환 시 크기가 변하지 않는다. */}
          <div className="grid shrink-0 items-center justify-items-end text-xs whitespace-nowrap">
            <label
              className="col-start-1 row-start-1 flex cursor-pointer items-center gap-1 text-[#a56b48] group-focus-within:invisible hover:text-[var(--seasonal-card-text-secondary)]"
              htmlFor="seasonal-card-nickname"
            >
              <Pencil aria-hidden="true" className="size-3" />
              닉네임 수정
            </label>
            <p
              className={cn(
                "invisible col-start-1 row-start-1 rounded-full bg-[#fbefdc] px-2.5 py-0.5 font-medium tabular-nums group-focus-within:visible",
                nickname.length > SEASONAL_CARD_NICKNAME_MAX_LENGTH && overLimitCounterClassName,
              )}
            >
              {Math.min(nickname.length, SEASONAL_CARD_NICKNAME_MAX_LENGTH)} /{" "}
              {SEASONAL_CARD_NICKNAME_MAX_LENGTH}자
            </p>
          </div>
        </div>
        {normalizedNickname.length === 0 ? (
          <p className={alertTextClassName}>{alertIcon}닉네임을 입력해 주세요.</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 text-xs text-[var(--seasonal-card-text)]">
        {/* 기본 안내와 경고를 같은 칸에 겹쳐 가장 긴 경고 높이를 확보하므로 전환 시 레이아웃이 밀리지 않는다. */}
        <div className="grid min-w-0 break-keep">
          <span
            aria-hidden="true"
            className={cn("invisible col-start-1 row-start-1", alertTextClassName)}
          >
            {alertIcon}좁은 화면에서도 읽을 수 있도록 최대 {SEASONAL_CARD_MESSAGE_MAX_LINES}줄로
            제한해요.
          </span>
          <label
            className={cn(
              "col-start-1 row-start-1 text-[var(--seasonal-card-text-secondary)]",
              limitFeedback && "invisible",
            )}
            htmlFor="seasonal-card-message"
          >
            최대 {SEASONAL_CARD_MESSAGE_MAX_LINES}줄까지 작성할 수 있어요.
          </label>
          <p
            aria-live="polite"
            className={cn("col-start-1 row-start-1", alertTextClassName)}
            role="status"
          >
            {limitFeedbackMessage ? (
              <>
                {alertIcon}
                {limitFeedbackMessage}
              </>
            ) : null}
          </p>
        </div>
        <p
          className={cn(
            "shrink-0 rounded-full bg-[#fbefdc] px-2.5 py-0.5 font-medium tabular-nums",
            messageCount > SEASONAL_CARD_MESSAGE_MAX_LENGTH && overLimitCounterClassName,
          )}
        >
          {messageCount} / {SEASONAL_CARD_MESSAGE_MAX_LENGTH}자
        </p>
      </div>
      {!onSubmit ? (
        <p className="shrink-0 text-xs text-muted-foreground">카드 저장 기능은 준비 중이에요.</p>
      ) : null}
      {limitMessage ? (
        <SeasonalCardLimitNotice
          className="shrink-0"
          id={limitNoticeId}
          live={writeBlock.message !== null}
          message={limitMessage}
        />
      ) : error ? (
        <p className={cn("shrink-0", alertTextClassName)} role="alert">
          {alertIcon}
          {error}
        </p>
      ) : null}
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:justify-between">
        <Button
          className={`font-display w-full sm:w-32 ${secondaryButtonClassName}`}
          onClick={onBack}
          type="button"
          variant="outline"
        >
          <List aria-hidden="true" /> 목록 보기
        </Button>
        <Button
          aria-describedby={limitMessage ? limitNoticeId : undefined}
          className={`font-display w-full sm:w-32 ${primaryButtonClassName}`}
          disabled={!canSubmit}
          type="submit"
        >
          <Send aria-hidden="true" /> {isSubmitting ? "보내는 중" : "카드 남기기"}
        </Button>
      </div>
    </form>
  );
}
