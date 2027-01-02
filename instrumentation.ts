export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { fillBlankEnvFromFiles } = await import("./lib/env-files");
  fillBlankEnvFromFiles();
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startSheetsSync } = await import("./lib/sheets/sync");
    startSheetsSync();
    const { startSchoolInbox } = await import("./lib/notify/school-client");
    startSchoolInbox();
  }
}
