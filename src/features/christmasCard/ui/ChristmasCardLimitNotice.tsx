import { cn } from "@/lib/utils";
import { CircleAlert } from "lucide-react";

// 닉네임 오류·메시지 제한 경고·저장 오류·작성 제한 안내가 같은 레드 톤과 아이콘을 쓴다.
export const christmasCardAlertTextClassName =
  "flex items-start gap-1 text-xs font-medium text-[#b4232c]";

interface ChristmasCardLimitNoticeProps {
  id?: string;
  message: string;
  className?: string;
  /** 매초 바뀌는 남은 시간처럼 반복 낭독이 방해되는 문구는 false로 두고 버튼의 aria-describedby로 연결한다. */
  live?: boolean;
}

/** 작성 제한·조회 실패 안내 문구. */
export function ChristmasCardLimitNotice({
  id,
  message,
  className,
  live = true,
}: ChristmasCardLimitNoticeProps) {
  return (
    <p
      className={cn(christmasCardAlertTextClassName, className)}
      id={id}
      role={live ? "status" : undefined}
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
      {message}
    </p>
  );
}
