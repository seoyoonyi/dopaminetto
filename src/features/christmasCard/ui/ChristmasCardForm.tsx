"use client";

import {
  CHRISTMAS_CARD_MESSAGE_MAX_LENGTH,
  CHRISTMAS_CARD_MESSAGE_MAX_LINES,
  CHRISTMAS_CARD_NICKNAME_MAX_LENGTH,
  validateChristmasCardMessage,
} from "@/features/christmasCard/model/christmasCardMessage";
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
  const [messageLineCount, setMessageLineCount] = useState(1);
  const [messageExceedsLimits, setMessageExceedsLimits] = useState(false);
  const [limitFeedback, setLimitFeedback] = useState<"characters" | "lines" | "paste" | null>(null);
  const [isComposing, setIsComposing] = useState(false);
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
  const normalizedNickname = nickname.trim();
  const { normalizedMessage, isValid } = validateChristmasCardMessage(message);
  const canSubmit =
    Boolean(onSubmit) &&
    normalizedNickname.length > 0 &&
    normalizedNickname.length <= CHRISTMAS_CARD_NICKNAME_MAX_LENGTH &&
    isValid &&
    !messageExceedsLimits &&
    !isComposing &&
    !isSubmitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing.current || !canSubmit || !onSubmit || submitLock.current) return;

    const field = event.currentTarget.elements.namedItem("christmas-card-message");
    if (
      field instanceof HTMLTextAreaElement &&
      measureChristmasCardMessage(field, message).exceedsLimits
    ) {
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
    <form className="flex w-full flex-col gap-3 p-3" onSubmit={handleSubmit}>
      <ChristmasCardFace
        editable
        inputId="christmas-card-message"
        message={message}
        onMessageCountChange={(count, lineCount, exceedsLimits) => {
          setMessageCount(count);
          setMessageLineCount(lineCount);
          setMessageExceedsLimits(exceedsLimits);
        }}
        onLimitFeedbackChange={setLimitFeedback}
        onComposingChange={(value) => {
          composing.current = value;
          setIsComposing(value);
        }}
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
        <label className="font-medium" htmlFor="christmas-card-message">
          메시지 제한: 최대 {CHRISTMAS_CARD_MESSAGE_MAX_LENGTH}자 · 최대{" "}
          {CHRISTMAS_CARD_MESSAGE_MAX_LINES}줄
        </label>
        <p className="shrink-0 tabular-nums">
          {messageCount} / {CHRISTMAS_CARD_MESSAGE_MAX_LENGTH}자
        </p>
      </div>
      <p
        aria-live="polite"
        className={`-mt-2 min-h-4 text-xs text-[#a14c3c] transition-opacity duration-200 ${limitFeedback || messageLineCount >= CHRISTMAS_CARD_MESSAGE_MAX_LINES ? "opacity-100" : "opacity-0"}`}
        role="status"
      >
        {limitFeedback === "paste"
          ? "제한에 맞춰 일부 내용만 붙여넣었어요."
          : limitFeedback === "characters"
            ? `최대 ${CHRISTMAS_CARD_MESSAGE_MAX_LENGTH}자까지 작성할 수 있어요.`
            : limitFeedback === "lines" ||
                messageExceedsLimits ||
                messageLineCount >= CHRISTMAS_CARD_MESSAGE_MAX_LINES
              ? `좁은 화면에서도 읽을 수 있도록 최대 ${CHRISTMAS_CARD_MESSAGE_MAX_LINES}줄로 제한해요.`
              : ""}
      </p>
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
