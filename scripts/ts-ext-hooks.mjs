import { existsSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const nextCacheStub = pathToFileURL(join(projectRoot, "scripts/next-cache-stub.mjs")).href;
const nextHeadersStub = pathToFileURL(join(projectRoot, "scripts/next-headers-stub.mjs")).href;

function existingFile(path) {
  return existsSync(path) && statSync(path).isFile();
}

function resolveTsPath(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    join(basePath, "index.ts"),
    join(basePath, "index.tsx"),
  ];
  return candidates.find((candidate) => existingFile(candidate));
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/cache" || specifier === "next/cache.js") {
    return {
      shortCircuit: true,
      url: nextCacheStub,
    };
  }

  if (specifier === "next/headers" || specifier === "next/headers.js") {
    return {
      shortCircuit: true,
      url: nextHeadersStub,
    };
  }

  if (specifier === "server-only") {
    return {
      shortCircuit: true,
      url: pathToFileURL(join(projectRoot, "scripts/server-only-stub.mjs")).href,
    };
  }

  if (specifier.startsWith("@/")) {
    const resolved = resolveTsPath(join(projectRoot, specifier.slice(2)));
    if (resolved) {
      return {
        shortCircuit: true,
        url: pathToFileURL(resolved).href,
      };
    }
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !extname(specifier) &&
    context.parentURL
  ) {
    const parentDir = dirname(fileURLToPath(context.parentURL));
    const tsPath = join(parentDir, `${specifier}.ts`);
    if (existsSync(tsPath)) {
      return {
        shortCircuit: true,
        url: pathToFileURL(tsPath).href,
      };
    }
  }

  return nextResolve(specifier, context);
}
