import { readdir, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

interface SourceLine {
  number: number;
  text: string;
}

const FUNCTION_BLOCK_PATTERNS = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b[^{}]*\{[^{}]*\}\s*;?\s*$/,
  /^(?!.*\b(?:if|for|while|switch|catch)\s*\()\s*(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*[^=]*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{[^{}]*\}\s*;?\s*$/,
  /^\s*(?:public\s+|private\s+|protected\s+|static\s+|async\s+|readonly\s+|abstract\s+|override\s+)*[A-Za-z_$][\w$]*\s*\([^)]*\)[^{;]*\{[^{}]*\}\s*;?\s*$/,
];

async function collectFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const path = resolve(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...await collectFiles(path));
      continue;
    }

    files.push(path);
  }

  return files;
}

function removeCommentsAndStrings(line: string): string {
  let result = "";
  let quote: "'" | '"' | "`" | undefined;
  let escaped = false;

  for (let index = 0; index < line.length; index += 1) {
    const current = line[index];
    const next = line[index + 1];

    if (escaped) {
      result += " ";
      escaped = false;
      continue;
    }

    if (quote) {
      if (current === "\\") {
        result += " ";
        escaped = true;
        continue;
      }

      if (current === quote) {
        quote = undefined;
      }

      result += " ";
      continue;
    }

    if (current === "/" && next === "/") {
      break;
    }

    if (current === "'" || current === '"' || current === "`") {
      quote = current;
      result += " ";
      continue;
    }

    result += current;
  }

  return result;
}

function sourceLines(content: string): SourceLine[] {
  return content.split(/\r?\n/).map((text, index) => ({
    number: index + 1,
    text,
  }));
}

function findOneLineFunctionBodies(
  file: string,
  content: string,
): string[] {
  const issues: string[] = [];

  for (const line of sourceLines(content)) {
    const normalized = removeCommentsAndStrings(line.text);

    if (FUNCTION_BLOCK_PATTERNS.some((pattern) => pattern.test(normalized))) {
      issues.push(
        `${file}:${line.number} function body must not be written on one line`,
      );
    }
  }

  return issues;
}

async function main(): Promise<void> {
  const roots = [resolve("src"), resolve("scripts")];
  const files = (await Promise.all(roots.map(collectFiles))).flat();
  const issues: string[] = [];

  for (const file of files) {
    const extension = extname(file).toLowerCase();

    if (extension !== ".ts" && extension !== ".ps1") {
      continue;
    }

    const content = await readFile(file, "utf8");
    issues.push(...findOneLineFunctionBodies(file, content));
  }

  if (issues.length > 0) {
    console.error("Maintainability check failed:\n");

    for (const issue of issues) {
      console.error(`- ${issue}`);
    }

    process.exitCode = 1;
    return;
  }

  console.log("Maintainability check PASSED.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});