"use client";

import { useState, type InputHTMLAttributes } from "react";
import { formatRuPhoneInput, formatTelegramNickInput } from "@/lib/booking/contact-format";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "defaultValue"> & {
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
};

export function PhoneInput({
  defaultValue = "",
  value,
  onValueChange,
  ...props
}: FieldProps) {
  const [inner, setInner] = useState(() => formatRuPhoneInput(defaultValue));
  const current = value ?? inner;

  return (
    <input
      {...props}
      type="tel"
      inputMode="tel"
      autoComplete={props.autoComplete ?? "tel"}
      placeholder={props.placeholder ?? "+7 (900) 000-00-00"}
      maxLength={18}
      value={current}
      onChange={(event) => {
        const next = formatRuPhoneInput(event.target.value);
        if (value === undefined) setInner(next);
        onValueChange?.(next);
      }}
    />
  );
}

export function TelegramNickInput({
  defaultValue = "",
  value,
  onValueChange,
  ...props
}: FieldProps) {
  const [inner, setInner] = useState(() => formatTelegramNickInput(defaultValue));
  const current = value ?? inner;

  return (
    <input
      {...props}
      autoComplete={props.autoComplete ?? "username"}
      placeholder={props.placeholder ?? "@username"}
      maxLength={65}
      value={current}
      onChange={(event) => {
        const next = formatTelegramNickInput(event.target.value);
        if (value === undefined) setInner(next);
        onValueChange?.(next);
      }}
    />
  );
}
