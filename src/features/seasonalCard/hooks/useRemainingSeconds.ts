import { useEffect, useState } from "react";

/** 다시 재는 간격. 표시는 1초 단위지만 0초 도달 후 버튼이 늦게 켜지지 않도록 짧게 둔다. */
const TICK_MS = 250;

/**
 * performance.now() 기준 availableAt까지 남은 시간을 1초 단위로 올림해 반환한다.
 * 타이머가 깰 때마다 단조 시계로 다시 재므로 백그라운드에서 타이머가 늦어지거나 멈췄다 돌아와도 실제 경과 시간대로 표시된다.
 * 새 availableAt을 아직 재지 않았으면 null(측정 중)을 반환한다. 호출자는 이를 막힌 상태로 다뤄 이전 값으로 일찍 열리지 않게 한다.
 */
export function useRemainingSeconds(availableAt: number | null): number | null {
  const [measured, setMeasured] = useState<{ availableAt: number; remainingMs: number } | null>(
    null,
  );

  useEffect(() => {
    if (availableAt === null) return;
    const measure = () => {
      const remainingMs = availableAt - performance.now();
      setMeasured({ availableAt, remainingMs });
      if (remainingMs <= 0) clearInterval(timer);
    };
    const first = setTimeout(measure, 0);
    const timer = setInterval(measure, TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [availableAt]);

  if (availableAt === null) return 0;
  if (measured?.availableAt !== availableAt) return null;
  return measured.remainingMs > 0 ? Math.ceil(measured.remainingMs / 1000) : 0;
}
