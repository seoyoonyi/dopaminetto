"use client";

import {
  CHRISTMAS_CARD_MESSAGE_MAX_LENGTH,
  CHRISTMAS_CARD_MESSAGE_MAX_LINES,
  CHRISTMAS_CARD_NICKNAME_MAX_LENGTH,
  validateChristmasCardMessage,
} from "@/features/christmasCard/model/christmasCardMessage";
import { cn } from "@/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { List, Send } from "lucide-react";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import Image from "next/image";

import type { ChristmasCard } from "../model/christmasCard";
import { ChristmasCardFace, measureChristmasCardMessage } from "./ChristmasCardFace";

// 크리스마스 카드 선택 팝업의 주요/보조 버튼과 같은 스타일
export const christmasCardPrimaryButtonClassName =
  "h-12 cursor-pointer gap-1.5 rounded-lg border border-transparent bg-[#c62026] text-[13px] font-bold text-white shadow-xs hover:bg-[#a81b20] focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]";
export const christmasCardSecondaryButtonClassName =
  "h-12 cursor-pointer gap-1.5 rounded-lg border border-[#713b20] bg-[#fff8ee] text-[13px] font-bold text-[#713b20] shadow-xs hover:bg-[#f7e7cf] hover:text-[#5a2a14] focus-visible:border-[#713b20] focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]";

const LIMIT_FEEDBACK_DURATION_MS = 3000;

interface ChristmasCardFormProps {
  nickname: string;
  onSubmit?: (nickname: string, message: string) => Promise<void | ChristmasCard>;
  onViewList: () => void;
  onBack: () => void;
  onClose: () => void;
  onComplete: () => void;
}

export function ChristmasCardForm({
  nickname: initialNickname,
  onSubmit,
  onViewList,
  onBack,
  onClose,
  onComplete,
}: ChristmasCardFormProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [message, setMessage] = useState("");
  const [messageCount, setMessageCount] = useState(0);
  const [messageExceedsLimits, setMessageExceedsLimits] = useState(false);
  // 같은 사유로 다시 초과해도 새 객체로 바꿔 자동 제거 타이머를 갱신한다.
  const [limitFeedback, setLimitFeedback] = useState<{
    reason: "characters" | "lines" | "paste";
  } | null>(null);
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
  useEffect(() => {
    if (!limitFeedback) return;
    const timer = window.setTimeout(() => setLimitFeedback(null), LIMIT_FEEDBACK_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [limitFeedback]);
  const normalizedNickname = nickname.trim();
  // 조합 중인 마지막 글자까지 포함한 입력값으로 버튼 활성화를 판단한다.
  const { isValid } = validateChristmasCardMessage(compositionDraft ?? message);
  const canSubmit =
    Boolean(onSubmit) &&
    normalizedNickname.length > 0 &&
    normalizedNickname.length <= CHRISTMAS_CARD_NICKNAME_MAX_LENGTH &&
    isValid &&
    !messageExceedsLimits &&
    !isSubmitting;
  const limitFeedbackMessage =
    limitFeedback?.reason === "paste"
      ? "제한에 맞춰 일부 내용만 붙여넣었어요."
      : limitFeedback?.reason === "characters"
        ? `최대 ${CHRISTMAS_CARD_MESSAGE_MAX_LENGTH}자까지 작성할 수 있어요.`
        : limitFeedback?.reason === "lines"
          ? `좁은 화면에서도 읽을 수 있도록 최대 ${CHRISTMAS_CARD_MESSAGE_MAX_LINES}줄로 제한해요.`
          : "";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !onSubmit || submitLock.current) return;

    const field = event.currentTarget.elements.namedItem("christmas-card-message");
    if (!(field instanceof HTMLTextAreaElement)) return;
    // 클릭이 입력창 blur보다 먼저 도착해도 blur로 조합을 확정한 뒤 확정값만 저장한다.
    if (composing.current) field.blur();
    if (composing.current) return;

    const { normalizedMessage, isValid: isFinalMessageValid } = validateChristmasCardMessage(
      field.value,
    );
    if (!isFinalMessageValid) return;
    if (measureChristmasCardMessage(field, field.value).exceedsLimits) {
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
    } catch {
      setError("카드를 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  if (isComplete) {
    return (
      <div className="flex flex-col items-center gap-6 px-3 pt-5 pb-3">
        <div className="flex flex-col items-center gap-4">
          <Image
            alt=""
            className="h-auto w-43"
            height={1024}
            sizes="172px"
            src="/assets/images/christmas-card-complete-dove.webp"
            width={1536}
          />
          <div className="flex flex-col items-center gap-1 text-center" role="status">
            <p className="font-display text-lg font-bold text-[#5a2a14]">카드를 남겼어요!</p>
            <p className="text-sm text-balance break-keep text-[#713b20]">
              따뜻한 마음이 크리스마스트리에 담겼어요.
            </p>
          </div>
        </div>
        <div className="flex justify-between gap-2">
          <Button
            className={`font-display w-32 ${christmasCardPrimaryButtonClassName}`}
            onClick={onViewList}
            type="button"
          >
            <List aria-hidden="true" /> 목록 보기
          </Button>
          <Button
            className={`font-display w-32 ${christmasCardSecondaryButtonClassName}`}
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
      <ChristmasCardFace
        editable
        inputId="christmas-card-message"
        message={message}
        onMessageCountChange={(count, _lineCount, exceedsLimits) => {
          setMessageCount(count);
          setMessageExceedsLimits(exceedsLimits);
        }}
        onLimitFeedbackChange={(reason) => setLimitFeedback(reason ? { reason } : null)}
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
        <div className="flex items-center gap-1 border-b border-[#c8a88b] px-1 py-1 text-sm text-[#63322d]">
          <label className="shrink-0 font-serif italic" htmlFor="christmas-card-nickname">
            From.
          </label>
          <Input
            autoComplete="off"
            className="h-auto min-w-0 flex-1 border-0 bg-transparent px-1 py-0 text-sm text-[#63322d] shadow-none focus-visible:ring-1 focus-visible:ring-[#a56b48]"
            id="christmas-card-nickname"
            maxLength={CHRISTMAS_CARD_NICKNAME_MAX_LENGTH}
            onChange={(event) => setNickname(event.target.value)}
            value={nickname}
          />
        </div>
        {normalizedNickname.length === 0 ? (
          <p className="text-xs text-destructive">닉네임을 입력해 주세요.</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 text-xs text-[#63322d]">
        {/* 기본 안내와 경고를 같은 칸에 겹쳐 가장 긴 경고 높이를 확보하므로 전환 시 레이아웃이 밀리지 않는다. */}
        <div className="grid min-w-0 break-keep">
          <span aria-hidden="true" className="invisible col-start-1 row-start-1">
            좁은 화면에서도 읽을 수 있도록 최대 {CHRISTMAS_CARD_MESSAGE_MAX_LINES}줄로 제한해요.
          </span>
          <label
            className={cn("col-start-1 row-start-1 text-[#713b20]", limitFeedback && "invisible")}
            htmlFor="christmas-card-message"
          >
            최대 {CHRISTMAS_CARD_MESSAGE_MAX_LINES}줄까지 작성할 수 있어요.
          </label>
          <p aria-live="polite" className="col-start-1 row-start-1 text-[#a14c3c]" role="status">
            {limitFeedbackMessage}
          </p>
        </div>
        <p className="shrink-0 rounded-full bg-[#fbefdc] px-2.5 py-0.5 font-medium tabular-nums">
          {messageCount} / {CHRISTMAS_CARD_MESSAGE_MAX_LENGTH}자
        </p>
      </div>
      {!onSubmit ? (
        <p className="shrink-0 text-xs text-muted-foreground">카드 저장 기능은 준비 중이에요.</p>
      ) : null}
      {error ? (
        <p className="shrink-0 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:justify-between">
        <Button
          className={`font-display w-full sm:w-32 ${christmasCardSecondaryButtonClassName}`}
          onClick={onBack}
          type="button"
          variant="outline"
        >
          <List aria-hidden="true" /> 목록 보기
        </Button>
        <Button
          className={`font-display w-full sm:w-32 ${christmasCardPrimaryButtonClassName}`}
          disabled={!canSubmit}
          type="submit"
        >
          <Send aria-hidden="true" /> {isSubmitting ? "보내는 중" : "카드 남기기"}
        </Button>
      </div>
    </form>
  );
}
