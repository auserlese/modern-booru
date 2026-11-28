import { useEffect, useState } from "react";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const RESEND_SECONDS = 30;

/** Counts down from `RESEND_SECONDS` once a second; `restart` starts it over. Resending is allowed again at zero. */
export function useCountdown(): { seconds: number; restart: () => void } {
  const [seconds, setSeconds] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (seconds <= 0) {
      return undefined;
    }

    const timer = setTimeout(
      () => {
        setSeconds((left) => left - 1);
      },
      inMilliseconds(1, TIME_UNIT.SECOND)
    );

    return () => {
      clearTimeout(timer);
    };
  }, [seconds]);

  return {
    seconds,
    restart: () => {
      setSeconds(RESEND_SECONDS);
    },
  };
}
