// The Skeptic's plain-code rules (check 3, "doubted", for unused-code items). They run before any
// model is asked and block the cases where code is clearly alive. They can only block.
import type { Item } from "../contracts.ts";

export interface TextHit { file: string; line: number; text: string }   // line is 1-based

export interface Evidence {
  item: Item;            // item.file, item.startLine, item.endLine (1-based, inclusive), item.symbol
  fileLines: string[];   // the whole file, split on "\n"; fileLines[0] is line 1
  hits: TextHit[];       // every text hit for item.symbol across the target
}

const MAX_REASON = 300;
const DEFINITION_STARTS = ["def ", "async def ", "class "];

const truncate = (reason: string): string => reason.slice(0, MAX_REASON);
const startsDefinition = (line: string): boolean => {
  const trimmed = line.trim();
  return DEFINITION_STARTS.some((start) => trimmed.startsWith(start));
};
const isDecorator = (line: string): boolean => line.trim().startsWith("@");

function validRange(item: Item, lineCount: number): boolean {
  const { startLine, endLine } = item;
  return Number.isInteger(startLine) && Number.isInteger(endLine)
    && startLine >= 1 && endLine >= startLine && endLine <= lineCount;
}

/** Same as /^__.+__$/, written without a regular expression. */
function isDunder(symbol: string): boolean {
  return symbol.length > 4 && symbol.startsWith("__") && symbol.endsWith("__") && !/[\n\r\u2028\u2029]/.test(symbol);
}

function missingEvidence(evidence: Evidence): string | undefined {
  const { item, fileLines } = evidence;
  if (typeof item.symbol !== "string" || item.symbol === "") return "missing evidence: symbol";
  if (!Array.isArray(fileLines) || fileLines.length === 0) return "missing evidence: file lines";
  if (!validRange(item, fileLines.length)) {
    return `missing evidence: valid range (${item.startLine}..${item.endLine} in ${fileLines.length} lines)`;
  }
  if (!Array.isArray(evidence.hits)) return "missing evidence: hits";
  // A working search always finds the definition itself; without it the search failed.
  if (!evidence.hits.some((hit) => insideDefinition(item, hit))) {
    return "missing evidence: the name search did not find the definition";
  }
  return undefined;
}

function isExported(file: string, fileLines: string[], symbol: string): boolean {
  if (file.endsWith("__init__.py")) return true;
  if (!fileLines.some((line) => line.includes("__all__"))) return false;
  const text = fileLines.join("\n");
  return text.includes(`"${symbol}"`) || text.includes(`'${symbol}'`);
}

/** The decorator line that registers the definition, trimmed, or undefined. */
function decoratorLine(item: Item, fileLines: string[]): string | undefined {
  // From startLine down to the first def/class line, inclusive.
  for (let index = item.startLine - 1; index < fileLines.length; index++) {
    const line = fileLines[index] ?? "";
    if (isDecorator(line)) return line.trim();
    if (startsDefinition(line)) break;
  }

  // Upward from startLine - 1: the first non-blank line.
  let index = item.startLine - 2;
  while (index >= 0 && (fileLines[index] ?? "").trim() === "") index--;
  if (index < 0) return undefined;
  const above = (fileLines[index] ?? "").trim();
  if (above.startsWith("@")) return above;

  // A decorator call spread over several lines ends with ")" or ",".
  if (!above.endsWith(")") && !above.endsWith(",")) return undefined;
  for (let up = index - 1; up >= 0; up--) {
    const line = fileLines[up] ?? "";
    if (startsDefinition(line)) return undefined;
    if (isDecorator(line)) return line.trim();
  }
  return undefined;
}

function insideDefinition(item: Item, hit: TextHit): boolean {
  return hit.file === item.file && hit.line >= item.startLine && hit.line <= item.endLine;
}

function outsideHit(item: Item, hits: TextHit[]): TextHit | undefined {
  return hits.find((hit) => !insideDefinition(item, hit));
}

function firstReason(evidence: Evidence): string | undefined {
  const missing = missingEvidence(evidence);
  if (missing !== undefined) return missing;

  const { item, fileLines, hits } = evidence;
  const symbol = item.symbol as string;

  if (isDunder(symbol)) return `rule dunder: ${symbol} is a special method`;
  if (isExported(item.file, fileLines, symbol)) return `rule export: ${symbol} is exported from ${item.file}`;

  const decorator = decoratorLine(item, fileLines);
  if (decorator !== undefined) return `rule decorator: ${symbol} is registered by ${decorator}`;

  const hit = outsideHit(item, hits);
  if (hit !== undefined) return `rule reference: ${symbol} appears at ${hit.file}:${hit.line}`;
  return undefined;
}

/** The reason to block, or undefined if no rule matches. Pure; never throws. */
export function blockReason(evidence: Evidence): string | undefined {
  try {
    const reason = firstReason(evidence);
    return reason === undefined ? undefined : truncate(reason);
  } catch (error) {
    // The Skeptic can only block: evidence that cannot be read is missing evidence.
    return truncate(`missing evidence: unreadable (${error instanceof Error ? error.message : String(error)})`);
  }
}

/** The definition's own lines, startLine..endLine. Empty array if the range is invalid. */
export function definitionLines(evidence: Evidence): string[] {
  const { item, fileLines } = evidence;
  if (!Array.isArray(fileLines) || !validRange(item, fileLines.length)) return [];
  return fileLines.slice(item.startLine - 1, item.endLine);
}
