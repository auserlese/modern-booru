import { useEffect, useState } from "react";

export const RESEND_SECONDS = 30;

/** Counts down from `RESEND_SECONDS` once a second; `restart` starts it over. Resending is allowed again at zero. */
export function useCountdown(): { seconds: number; restart: () => void } {
  const [seconds, setSeconds] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (seconds <= 0) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setSeconds((left) => left - 1);
    }, 1000);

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
