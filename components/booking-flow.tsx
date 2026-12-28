"use client";

import Image from "next/image";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { ensureBookingClientAction, listFreeCarsAction, submitBookingFormAction } from "@/app/booking/actions";
import { PhoneInput, TelegramNickInput } from "@/components/contact-inputs";
import { useSeatHold } from "@/components/seat-hold";
import { SessionPicker } from "@/components/session-picker";
import {
  formatDayMonth,
  formatTimeRange,
  formatWeekday,
  venueLabel,
} from "@/lib/schedule-format";
import type { FleetCar } from "@/lib/booking/fleet";
import type { BookingSessionOption } from "@/lib/booking/sessions";
import type { CarMode } from "@/lib/booking/types";

const initialState: { error?: string; bookingId?: number } = {};

function sessionSummary(session: BookingSessionOption) {
  return {
    venue: venueLabel(session.venue),
    weekday: formatWeekday(session.date),
    date: formatDayMonth(session.date),
    time: formatTimeRange(session.startTime, session.endTime),
  };
}

export function BookingFlow({
  sessions,
  initialSessionId,
  initialCars,
}: {
  sessions: BookingSessionOption[];
  initialSessionId: number | null;
  initialCars: FleetCar[];
}) {
  const initialSession =
    initialSessionId == null
      ? null
      : (sessions.find((session) => session.id === initialSessionId && !session.isFull) ?? null);

  const [selectedId, setSelectedId] = useState<number | null>(initialSession?.id ?? null);
  const [pickerOpen, setPickerOpen] = useState(initialSession == null);
  const [carMode, setCarMode] = useState<CarMode>("own");
  const [fleetCarId, setFleetCarId] = useState<number | null>(null);
  const [cars, setCars] = useState<FleetCar[]>(initialCars);
  const [carsPending, setCarsPending] = useState(false);
  const [carsError, setCarsError] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [telegramNick, setTelegramNick] = useState("");
  const [ownCar, setOwnCar] = useState("");
  const [ownPlate, setOwnPlate] = useState("");
  const [comment, setComment] = useState("");
  const [state, formAction, pending] = useActionState(submitBookingFormAction, initialState);
  const formStartedAt = useRef(0);
  const carsRequestId = useRef(0);
  const carsSessionId = useRef<number | null>(initialSession?.id ?? null);

  useEffect(() => {
    void ensureBookingClientAction();
  }, []);

  useEffect(() => {
    if (selectedId != null && !pickerOpen && formStartedAt.current === 0) {
      formStartedAt.current = Date.now();
    }
  }, [selectedId, pickerOpen]);

  function markFormStarted() {
    formStartedAt.current = Date.now();
  }

  function stampFormStart(event: FormEvent<HTMLFormElement>) {
    const input = event.currentTarget.elements.namedItem("formStartedAt");
    if (input instanceof HTMLInputElement && formStartedAt.current > 0) {
      input.value = String(formStartedAt.current);
    }
  }

  const selected = selectedId == null ? null : (sessions.find((session) => session.id === selectedId) ?? null);
  const hold = useSeatHold(state.bookingId ? null : (selected?.id ?? null));

  async function loadCars(sessionId: number) {
    const requestId = ++carsRequestId.current;
    carsSessionId.current = sessionId;
    setCarsPending(true);
    setCarsError(false);
    setCars([]);
    try {
      const nextCars = await listFreeCarsAction(sessionId);
      if (requestId !== carsRequestId.current || carsSessionId.current !== sessionId) return;
      setCars(nextCars);
    } catch {
      if (requestId !== carsRequestId.current || carsSessionId.current !== sessionId) return;
      setCars([]);
      setCarsError(true);
    } finally {
      if (requestId === carsRequestId.current && carsSessionId.current === sessionId) {
        setCarsPending(false);
      }
    }
  }

  async function chooseSession(sessionId: number) {
    const session = sessions.find((item) => item.id === sessionId);
    if (!session || session.isFull) return;
    setSelectedId(sessionId);
    setPickerOpen(false);
    markFormStarted();
    setFleetCarId(null);
    await loadCars(sessionId);
  }

  function closePicker() {
    if (selectedId == null) return;
    setPickerOpen(false);
    markFormStarted();
  }

  if (state.bookingId) {
    return (
      <div className="booking-success" role="status">
        <h2>Заявка отправлена</h2>
        <p>Дождитесь подтверждения от школы.</p>
      </div>
    );
  }

  return (
    <div className="booking-flow">
      {selected ? (
        <div className="booking-selected">
          <div>
            <p className="booking-selected-date">
              {sessionSummary(selected).weekday},{" "}
              {sessionSummary(selected).date}
            </p>
            <p className="booking-selected-meta">
              {sessionSummary(selected).venue} · {sessionSummary(selected).time}
            </p>
          </div>
          <button
            type="button"
            className="button button-quiet booking-change"
            onClick={() => (pickerOpen ? closePicker() : setPickerOpen(true))}
          >
            {pickerOpen ? "Отмена" : "Изменить"}
          </button>
        </div>
      ) : null}

      {pickerOpen ? (
        <SessionPicker
          sessions={sessions}
          selectedId={selectedId}
          onSelect={chooseSession}
          onClose={selectedId == null ? undefined : closePicker}
        />
      ) : null}

      {selected ? (
        <form
          className="booking-form"
          action={formAction}
          hidden={pickerOpen}
          onSubmit={stampFormStart}
          onReset={(event) => event.preventDefault()}
        >
          <input type="hidden" name="sessionId" value={selected.id} />
          <input type="hidden" name="holdToken" value={hold.token} />
          <input type="hidden" name="carMode" value={carMode} />
          <input type="hidden" name="formStartedAt" defaultValue="" />
          <div className="booking-hp" aria-hidden="true">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>
          {carMode === "rental" && fleetCarId ? <input type="hidden" name="fleetCarId" value={fleetCarId} /> : null}

          <p className="booking-pass-note">
            Просим вас тщательно заполнить все данные для дальнейшего оформления пропусков на территорию НАМИ.
          </p>

          <div className="booking-fields">
            <label className="field-wide">
              ФИО
              <input
                name="fullName"
                autoComplete="name"
                placeholder="Фамилия, имя, отчество"
                maxLength={100}
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </label>
            <label>
              Телефон
              <PhoneInput
                name="phone"
                placeholder="+7 (000) 000-00-00"
                required
                value={phone}
                onValueChange={setPhone}
              />
            </label>
            <label>
              Электронная почта
              <input
                type="email"
                name="email"
                autoComplete="email"
                placeholder="name@example.com"
                maxLength={120}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="field-wide">
              Ник Telegram
              <TelegramNickInput
                name="telegramNick"
                placeholder="@username"
                required
                value={telegramNick}
                onValueChange={setTelegramNick}
              />
              <span>В Telegram будут поступать уведомления от школы со статусом записи</span>
            </label>
          </div>

          <fieldset className="booking-car-mode">
            <legend>Автомобиль</legend>
            <div className="booking-car-toggle">
              <button
                type="button"
                className={carMode === "own" ? "button button-accent" : "button button-quiet booking-pick"}
                aria-pressed={carMode === "own"}
                onClick={() => setCarMode("own")}
              >
                Своя машина
              </button>
              <button
                type="button"
                className={carMode === "rental" ? "button button-accent" : "button button-quiet booking-pick"}
                aria-pressed={carMode === "rental"}
                onClick={() => setCarMode("rental")}
              >
                Аренда
              </button>
            </div>
          </fieldset>

          {carMode === "own" ? (
            <div className="booking-fields">
              <label className="field-wide">
                Марка и модель
                <input
                  name="ownCar"
                  placeholder="марка и модель"
                  maxLength={120}
                  required
                  value={ownCar}
                  onChange={(event) => setOwnCar(event.target.value)}
                />
              </label>
              <label className="field-wide">
                Госномер
                <input
                  name="ownPlate"
                  placeholder="А111АА777"
                  autoCapitalize="characters"
                  maxLength={20}
                  required
                  value={ownPlate}
                  onChange={(event) => setOwnPlate(event.target.value)}
                />
              </label>
            </div>
          ) : (
            <div className="booking-rental">
              {carsPending ? <p className="schedule-empty">Загружаем свободные машины…</p> : null}
              {!carsPending && carsError ? (
                <p className="booking-error" role="alert">
                  Не удалось загрузить свободные машины.
                </p>
              ) : null}
              {!carsPending && !carsError && cars.length === 0 ? (
                <p className="schedule-empty">Свободных машин на это занятие нет.</p>
              ) : null}
              {!carsPending && !carsError && cars.length > 0 ? (
                <div className="fleet-grid booking-rental-grid">
                  {cars.map((car) => {
                    const selectedCar = fleetCarId === car.id;
                    return (
                      <button
                        type="button"
                        className={selectedCar ? "fleet-card booking-car booking-car-selected" : "fleet-card booking-car"}
                        key={car.id}
                        aria-pressed={selectedCar}
                        onClick={() => setFleetCarId(car.id)}
                      >
                        <div className="fleet-photo">
                          <Image src={car.image} alt={car.name} fill sizes="(max-width: 720px) 50vw, 33vw" />
                        </div>
                        <div>
                          <h2>{car.name}</h2>
                          <p>{car.gearbox}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}

          <label className="field-wide booking-comment">
            Комментарий
            <textarea
              name="comment"
              placeholder="Необязательно"
              rows={3}
              maxLength={500}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </label>

          {hold.error ? (
            <p className="booking-error" role="alert">
              {hold.error}
            </p>
          ) : null}

          {state.error ? (
            <p className="booking-error" role="alert">
              {state.error}
            </p>
          ) : null}

          <button
            className="button button-accent"
            type="submit"
            disabled={
              pending ||
              !hold.ready ||
              Boolean(hold.error) ||
              (carMode === "rental" && (carsPending || carsError || fleetCarId == null))
            }
          >
            {pending ? "Отправляем…" : "Записаться"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
