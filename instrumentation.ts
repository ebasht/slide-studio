export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { fillBlankEnvFromFiles } = await import("./lib/env-files");
  fillBlankEnvFromFiles();
}
