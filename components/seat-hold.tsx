"use client";

import { useEffect, useRef, useState } from "react";
import { holdSeatAction, releaseSeatHoldAction } from "@/app/booking/actions";

const HOLD_TOKEN_KEY = "ss-seat-hold";
const activeHoldEffects = new Map<string, number>();

export function seatHoldToken() {
  const existing = window.localStorage.getItem(HOLD_TOKEN_KEY);
  if (existing) return existing;
  const token = crypto.randomUUID();
  window.localStorage.setItem(HOLD_TOKEN_KEY, token);
  return token;
}

function retainHoldEffect(token: string) {
  activeHoldEffects.set(token, (activeHoldEffects.get(token) ?? 0) + 1);
}

function releaseHoldEffect(token: string) {
  const next = (activeHoldEffects.get(token) ?? 1) - 1;
  if (next <= 0) activeHoldEffects.delete(token);
  else activeHoldEffects.set(token, next);
}

export function useSeatHold(sessionId: number | null) {
  const activeSessionId = sessionId != null && sessionId > 0 ? sessionId : null;
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [readySessionId, setReadySessionId] = useState<number | null>(null);
  const holdIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeSessionId == null) return;

    let cancelled = false;
    const nextToken = seatHoldToken();
    retainHoldEffect(nextToken);

    holdSeatAction(activeSessionId, nextToken)
      .then((result) => {
        if (cancelled) {
          if (!("error" in result) && !activeHoldEffects.has(nextToken)) {
            void releaseSeatHoldAction(result.holdId);
          }
          return;
        }
        setToken(nextToken);
        setReadySessionId(activeSessionId);
        if ("error" in result) {
          holdIdRef.current = null;
          setError(result.error);
          return;
        }
        holdIdRef.current = result.holdId;
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        holdIdRef.current = null;
        setToken(nextToken);
        setReadySessionId(activeSessionId);
        setError("Не удалось закрепить место");
      });

    return () => {
      cancelled = true;
      releaseHoldEffect(nextToken);
      const holdId = holdIdRef.current;
      holdIdRef.current = null;
      if (holdId && !activeHoldEffects.has(nextToken)) void releaseSeatHoldAction(holdId);
    };
  }, [activeSessionId]);

  return {
    token,
    error: readySessionId === activeSessionId ? error : null,
    ready: activeSessionId == null || readySessionId === activeSessionId,
  };
}
