"use client";

import {
  createContext,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

type BookingContextValue = {
  open: (date?: string) => void;
};

const BookingContext = createContext<BookingContextValue | null>(null);

export function useBooking() {
  const value = useContext(BookingContext);
  if (!value) {
    throw new Error("useBooking must be used within BookingProvider");
  }
  return value;
}

export function BookingProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const suggestedDateRef = useRef("");
  const [status, setStatus] = useState("");

  function open(date = "") {
    const form = formRef.current;
    const comment = form?.elements.namedItem("comment");
    if (comment instanceof HTMLTextAreaElement) {
      if (!comment.value || comment.value === suggestedDateRef.current) {
        suggestedDateRef.current = date;
        comment.value = date;
      }
    }
    setStatus("");
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  function onDialogClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) close();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("Это макет. Данные не отправляются.");
  }

  return (
    <BookingContext.Provider value={{ open }}>
      {children}
      <dialog
        id="booking"
        ref={dialogRef}
        aria-labelledby="booking-title"
        onClick={onDialogClick}
      >
        <form id="booking-form" ref={formRef} method="dialog" onSubmit={onSubmit}>
          <button type="button" className="close" aria-label="Закрыть" onClick={close}>
            ×
          </button>
          <h2 id="booking-title">Запись на занятие</h2>
          <p>Оставьте контакты. Школа подтвердит дату и условия занятия.</p>
          <div className="booking-fields">
            <label>
              Электронная почта <span>(необязательно)</span>
              <input type="email" name="email" autoComplete="email" placeholder="name@example.com" maxLength={120} />
            </label>
            <label>
              Имя{" "}
              <input name="name" autoComplete="name" placeholder="Фамилия, имя, отчество" maxLength={100} required />
            </label>
            <label>
              Телефон{" "}
              <input type="tel" name="phone" autoComplete="tel" placeholder="+7 (000) 000-00-00" maxLength={34} required />
            </label>
            <label>
              Ваш авто <span>(необязательно)</span>
              <input name="car" placeholder="Марка и модель" maxLength={100} />
            </label>
            <label>
              Номер авто <span>(необязательно)</span>
              <input name="plate" placeholder="А111АА777" autoCapitalize="characters" maxLength={20} />
            </label>
            <label className="field-wide">
              Желаемая дата занятия, комментарии <span>(необязательно)</span>
              <textarea name="comment" placeholder="В свободной форме" rows={2} maxLength={500} />
            </label>
          </div>
          <div className="booking-consent-group">
            <label className="booking-consent">
              <input type="checkbox" name="consent" required />{" "}
              <span>Согласен на обработку персональных данных</span>
            </label>
            <a className="booking-consent-link" href="/personal-data-consent.pdf" target="_blank" rel="noopener noreferrer">
              Текст согласия (PDF) <span aria-hidden="true">↗</span>
            </a>
          </div>
          <button className="button button-accent" type="submit">
            Записаться
          </button>
          <p className="form-note" id="booking-status" role="status">
            {status}
          </p>
        </form>
      </dialog>
    </BookingContext.Provider>
  );
}

export function BookButton({
  children,
  className,
  date,
  ariaLabel,
}: {
  children: ReactNode;
  className: string;
  date?: string;
  ariaLabel?: string;
}) {
  const { open } = useBooking();
  return (
    <button type="button" className={className} aria-label={ariaLabel} onClick={() => open(date)}>
      {children}
    </button>
  );
}
