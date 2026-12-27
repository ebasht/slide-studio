import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function parseEnvFile(text: string) {
  const parsed: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

function isBlank(value: string | undefined) {
  return value == null || value.trim() === "";
}

export function fillBlankEnvFromFiles(
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
) {
  const nodeEnv = env.NODE_ENV || "development";
  const files = [`.env.${nodeEnv}.local`, ".env.local", `.env.${nodeEnv}`, ".env"];

  for (const file of files) {
    let text = "";
    try {
      text = readFileSync(resolve(cwd, file), "utf8");
    } catch {
      continue;
    }
    const parsed = parseEnvFile(text);
    for (const [key, value] of Object.entries(parsed)) {
      if (isBlank(env[key]) && !isBlank(value)) {
        env[key] = value;
      }
    }
  }
}
