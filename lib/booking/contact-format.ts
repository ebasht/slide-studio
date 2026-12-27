export function formatRuPhoneInput(value: string): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("8")) digits = `7${digits.slice(1)}`;
  else if (digits.startsWith("9")) digits = `7${digits}`;
  else if (!digits.startsWith("7")) digits = `7${digits}`;
  digits = digits.slice(0, 11);

  const national = digits.slice(1);
  let formatted = "+7";
  if (!national) return formatted;
  formatted += ` (${national.slice(0, 3)}`;
  if (national.length < 3) return formatted;
  formatted += ")";
  if (national.length > 3) formatted += ` ${national.slice(3, 6)}`;
  if (national.length > 6) formatted += `-${national.slice(6, 8)}`;
  if (national.length > 8) formatted += `-${national.slice(8, 10)}`;
  return formatted;
}

export function formatTelegramNickInput(value: string): string {
  const trimmed = String(value ?? "").replace(/^\s+/, "");
  if (!trimmed) return "";
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function normalizeTelegramNick(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "")
    .trim()
    .replace(/^@+/, "");
  return trimmed ? trimmed : null;
}
