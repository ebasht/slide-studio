export function notifyTimeoutMs() {
  const parsed = Number(process.env.NOTIFY_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return 10_000;
}

export async function withNotifyTimeout<T>(work: Promise<T>, label: string): Promise<T> {
  const ms = notifyTimeoutMs();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out`));
    }, ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
