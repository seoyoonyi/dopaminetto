"use client";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Play, SkipForward, X } from "lucide-react";

import { useCallback, useEffect, useRef, useState } from "react";

import Image from "next/image";

interface NewYearWishOpeningDialogProps {
  onFinish: () => void;
}

type PlaybackStatus = "loading" | "playing" | "blocked" | "error";

function isAutoplayBlocked(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "NotAllowedError"
  );
}

export function NewYearWishOpeningDialog({ onFinish }: NewYearWishOpeningDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playRequestRef = useRef(0);
  const isMountedRef = useRef(false);
  const finishedRef = useRef(false);
  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>("loading");

  const playVideo = useCallback((showLoading = false) => {
    const video = videoRef.current;
    if (!video) return;

    const requestId = ++playRequestRef.current;
    if (showLoading) setPlaybackStatus("loading");

    try {
      void video.play().then(
        () => {
          if (!isMountedRef.current) {
            video.pause();
            return;
          }
          if (playRequestRef.current === requestId) setPlaybackStatus("playing");
        },
        (error: unknown) => {
          if (!isMountedRef.current || playRequestRef.current !== requestId) return;
          setPlaybackStatus(isAutoplayBlocked(error) ? "blocked" : "error");
        },
      );
    } catch (error) {
      if (isMountedRef.current && playRequestRef.current === requestId) {
        setPlaybackStatus(isAutoplayBlocked(error) ? "blocked" : "error");
      }
    }
  }, []);

  const finishOnce = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish();
  }, [onFinish]);

  useEffect(() => {
    isMountedRef.current = true;
    let isActive = true;
    let video: HTMLVideoElement | null = null;
    queueMicrotask(() => {
      if (!isActive) return;
      video = videoRef.current;
      playVideo();
    });

    return () => {
      isActive = false;
      isMountedRef.current = false;
      playRequestRef.current += 1;
      video?.pause();
      if (video) video.currentTime = 0;
    };
  }, [playVideo]);

  return (
    <Dialog modal open onOpenChange={(open) => !open && finishOnce()}>
      <DialogContent
        className="fixed top-1/2 left-1/2 h-auto max-h-[calc(100dvh-2rem)] w-[min(72rem,calc(100vw-2rem))] max-w-none translate-x-[-50%] translate-y-[-50%] gap-0 overflow-y-auto rounded-2xl border-2 border-[#704638] bg-[#fae5e8] p-0 text-[#704638] sm:max-h-[calc(100dvh-4rem)] sm:max-w-none"
        showCloseButton={false}
      >
        <div className="flex flex-col bg-[#fae5e8]">
          <DialogHeader className="relative flex h-14 shrink-0 items-center justify-center border-b border-[#e8c4ad] bg-[#f7e1e5] px-14 text-center">
            <DialogTitle className="font-display text-lg font-bold">새해 인사</DialogTitle>
            <DialogDescription className="sr-only">
              새해 인사 영상을 재생합니다. 건너뛰거나 닫아 타운으로 돌아갈 수 있습니다.
            </DialogDescription>
            <DialogClose asChild>
              <Button
                aria-label="새해 인사 닫기"
                className="absolute top-1/2 right-2 size-10 -translate-y-1/2 cursor-pointer text-[#8b5d52] hover:bg-transparent hover:text-[#704638] focus-visible:ring-2 focus-visible:ring-[#dda65a]"
                size="icon"
                type="button"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </DialogClose>
          </DialogHeader>

          <main className="flex flex-col items-center justify-center gap-4 p-4 sm:gap-5 sm:p-6">
            <div className="relative aspect-video w-full max-w-[min(100%,calc((100dvh-16rem)*16/9))] overflow-hidden rounded-xl border border-[#e8c4ad] bg-[#f7e1e5]">
              <Image
                alt=""
                className="object-cover"
                fill
                priority
                sizes="(max-width: 768px) 100vw, 1152px"
                src="/assets/images/new_year_character_greeting.jpg"
              />
              <video
                aria-label="새해 인사 영상"
                className="absolute inset-0 size-full bg-transparent object-cover"
                onEnded={finishOnce}
                onError={() => setPlaybackStatus("error")}
                playsInline
                preload="auto"
                poster="/assets/images/new_year_character_greeting.jpg"
                ref={videoRef}
              >
                <source src="/assets/media/new_year_character_greeting.mp4" type="video/mp4" />
              </video>

              {playbackStatus === "blocked" ? (
                <div className="absolute inset-0 flex items-center justify-center bg-[#704638]/15 p-4">
                  <Button
                    aria-label="새해 영상 재생"
                    className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#704638]/50 bg-[#fff8ee]/90 text-[#704638] shadow-sm hover:bg-[#fff8ee] focus-visible:ring-2 focus-visible:ring-[#dda65a]"
                    onClick={() => playVideo(true)}
                    type="button"
                  >
                    <Play aria-hidden="true" className="size-7 fill-current" />
                  </Button>
                </div>
              ) : playbackStatus === "error" ? (
                <p
                  aria-live="polite"
                  className="font-display absolute inset-x-4 bottom-4 rounded-lg bg-[#fff8ee]/95 px-4 py-3 text-center text-sm text-[#704638]"
                >
                  영상을 재생할 수 없습니다. 건너뛰고 타운으로 이동할 수 있어요.
                </p>
              ) : null}
            </div>

            <Button
              className="font-display min-h-11 cursor-pointer border border-[#704638] bg-[#fff8ee] px-4 text-[#704638] hover:bg-[#f7e1e5] focus-visible:ring-2 focus-visible:ring-[#dda65a]"
              onClick={finishOnce}
              type="button"
              variant="outline"
            >
              <SkipForward aria-hidden="true" className="mr-2 size-4" />
              영상 건너뛰기
            </Button>
          </main>
        </div>
      </DialogContent>
    </Dialog>
  );
}
