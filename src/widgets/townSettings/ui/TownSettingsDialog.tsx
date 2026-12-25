"use client";

import { PresenceNotificationSettings } from "@/features/presence";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

/**
 * 설정 모달의 content shell.
 *
 * - `Dialog` root는 만들지 않는다. 상위(`TownSettingsButton`)의 `Dialog` context 안에서
 *   `DialogContent` 이하만 렌더한다.
 * - 데스크톱 2열 구조다. 왼쪽은 카테고리 라벨, 오른쪽은 해당 카테고리의 내용이다.
 * - feature별 설정 UI를 조합하고 세부 상태 관리는 각 feature에 맡긴다.
 */
export function TownSettingsDialog() {
  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>설정</DialogTitle>
        <DialogDescription className="sr-only">타운 환경 설정</DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <div className="shrink-0 sm:w-32 sm:border-r sm:pr-6">
          <p className="rounded-md bg-accent px-3 py-2 text-center text-sm font-medium text-accent-foreground">
            알림
          </p>
        </div>

        <div className="h-48 min-w-0 flex-1 overflow-y-auto">
          <PresenceNotificationSettings />
        </div>
      </div>
    </DialogContent>
  );
}
