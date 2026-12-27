"use client";

import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { listBookingSessionsAction, listFreeCarsAction } from "@/app/booking/actions";
import { BookingFlow } from "@/components/booking-flow";
import { seatHoldToken } from "@/components/seat-hold";
import type { FleetCar } from "@/lib/booking/fleet";
import type { BookingSessionOption } from "@/lib/booking/sessions";

type BookingContextValue = {
  open: (sessionId?: number) => void;
};

const BookingContext = createContext<BookingContextValue | null>(null);

export function useBooking() {
  const value = useContext(BookingContext);
  if (!value) {
    throw new Error("useBooking must be used within BookingProvider");
  }
  return value;
}

function parseSessionId(value: string | null) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

function bookingHref(sessionId: number | undefined, openBooking: boolean) {
  const url = new URL(window.location.href);
  if (openBooking) {
    url.searchParams.set("book", "1");
    if (sessionId) url.searchParams.set("session", String(sessionId));
    else url.searchParams.delete("session");
  } else {
    url.searchParams.delete("book");
    url.searchParams.delete("session");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

function BookingDialog({
  sessionId,
  onClose,
}: {
  sessionId?: number;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ignoreCloseRef = useRef(false);
  const [sessions, setSessions] = useState<BookingSessionOption[] | null>(null);
  const [cars, setCars] = useState<FleetCar[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    ignoreCloseRef.current = false;
    if (!dialog.open) dialog.showModal();
    return () => {
      ignoreCloseRef.current = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      listBookingSessionsAction(seatHoldToken()),
      sessionId ? listFreeCarsAction(sessionId) : Promise.resolve([] as FleetCar[]),
    ])
      .then(([nextSessions, nextCars]) => {
        if (cancelled) return;
        setSessions(nextSessions);
        setCars(nextCars);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <dialog
      className="booking-dialog"
      ref={dialogRef}
      aria-labelledby="booking-dialog-title"
      onClose={() => {
        if (!ignoreCloseRef.current) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="booking-dialog-body">
        <button className="close" type="button" aria-label="Закрыть" onClick={onClose}>
          ×
        </button>
        <h2 id="booking-dialog-title">Запись на занятие</h2>
        {error ? (
          <p className="booking-error" role="alert">
            Не удалось загрузить запись. Попробуйте ещё раз.
          </p>
        ) : null}
        {!error && sessions == null ? <p>Загружаем запись…</p> : null}
        {!error && sessions ? (
          <BookingFlow
            key={sessionId ?? "any"}
            sessions={sessions}
            initialSessionId={sessionId ?? null}
            initialCars={cars}
          />
        ) : null}
      </div>
    </dialog>
  );
}

function BookingDialogGate({ onClose }: { onClose: () => void }) {
  const searchParams = useSearchParams();
  if (searchParams.get("book") !== "1") return null;

  const sessionId = parseSessionId(searchParams.get("session"));
  return <BookingDialog key={sessionId ?? "any"} sessionId={sessionId} onClose={onClose} />;
}

export function BookingProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const open = useCallback(
    (sessionId?: number) => {
      router.replace(bookingHref(sessionId, true), { scroll: false });
    },
    [router],
  );

  const close = useCallback(() => {
    router.replace(bookingHref(undefined, false), { scroll: false });
  }, [router]);

  return (
    <BookingContext.Provider value={{ open }}>
      {children}
      <Suspense fallback={null}>
        <BookingDialogGate onClose={close} />
      </Suspense>
    </BookingContext.Provider>
  );
}

export function BookButton({
  children,
  className,
  sessionId,
  ariaLabel,
}: {
  children: ReactNode;
  className: string;
  sessionId?: number;
  ariaLabel?: string;
}) {
  const { open } = useBooking();
  return (
    <button className={className} type="button" aria-label={ariaLabel} onClick={() => open(sessionId)}>
      {children}
    </button>
  );
}
