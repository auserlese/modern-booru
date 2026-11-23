import {
  type CompareOp,
  type InvalidReason,
  type Mode,
  type NumberTest,
  type OrderDirection,
  type OrderField,
  type Query,
  type SetKey,
  type Span,
  type Term,
  orderDefaultDirection,
  setValues,
} from "./ast";
import { isNumericKey, isOrderField, metaKeyAliases, orderAliases, ratingAliases } from "./meta";

export type ParseIssue = {
  /** Index into `query.terms` and `spans`. */
  readonly index: number;
  readonly reason: InvalidReason;
  readonly text: string;
  readonly span: Span;
};

export type ParseResult = {
  readonly query: Query;
  /** `spans[i]` is where `query.terms[i]` sits in the parsed text. */
  readonly spans: readonly Span[];
  /** The invalid terms, for highlighting. A Query always parses; nothing throws. */
  readonly issues: readonly ParseIssue[];
};

type RawToken = { readonly text: string; readonly span: Span; readonly unterminated: boolean };

const isSpace = (char: string | undefined) => char !== undefined && /\s/.test(char);

/** Splits on whitespace, except inside a double-quoted body that starts a token (after an optional `-` or `~`). */
function tokenize(text: string): RawToken[] {
  const tokens: RawToken[] = [];
  let index = 0;

  while (index < text.length) {
    if (isSpace(text[index])) {
      index += 1;
      continue;
    }

    const start = index;
    const bodyStart = text[index] === "-" || text[index] === "~" ? index + 1 : index;
    let unterminated = false;

    if (text[bodyStart] === '"') {
      const close = text.indexOf('"', bodyStart + 1);

      if (close === -1) {
        index = text.length;
        unterminated = true;
      } else {
        index = close + 1;
      }
    }

    while (index < text.length && !isSpace(text[index])) {
      index += 1;
    }

    tokens.push({ text: text.slice(start, index), span: { start, end: index }, unterminated });
  }

  return tokens;
}

const invalid = (reason: InvalidReason, text: string): Term => ({ kind: "invalid", reason, text });

const COMPARE = /^(>=|<=|>|<|=)?(-?\d+)$/;
const RANGE = /^(-?\d+)?\.\.(-?\d+)?$/;

function isCompareOp(value: string): value is CompareOp {
  return value === "=" || value === ">" || value === ">=" || value === "<" || value === "<=";
}

function parseNumberTest(value: string): NumberTest | InvalidReason {
  if (value === "") {
    return "empty_value";
  }

  const range = RANGE.exec(value);

  if (range) {
    const min = range[1] === undefined ? null : Number(range[1]);
    const max = range[2] === undefined ? null : Number(range[2]);

    if ((min === null && max === null) || (min !== null && max !== null && min > max)) {
      return "bad_range";
    }

    return { kind: "range", min, max };
  }

  const compare = COMPARE.exec(value);
  const number = Number(compare?.[2]);

  if (!compare || !Number.isSafeInteger(number)) {
    return "bad_number";
  }

  const op = compare[1] ?? "=";

  return { kind: "cmp", op: isCompareOp(op) ? op : "=", value: number };
}

function parseSetValues(key: SetKey, value: string): readonly string[] | InvalidReason {
  const allowed = setValues[key];
  const picked = new Set<string>();

  for (const part of value.split(",")) {
    const word = part.toLowerCase();

    if (word === "") {
      return "empty_value";
    }

    const normalized = key === "rating" ? ratingAliases[word] : word;

    if (normalized === undefined || !allowed.includes(normalized)) {
      return "unknown_value";
    }

    picked.add(normalized);
  }

  return allowed.filter((candidate) => picked.has(candidate));
}

function parseOrder(value: string): { field: OrderField; dir: OrderDirection } | InvalidReason {
  const word = value.toLowerCase();
  const suffix = /_(asc|desc)$/.exec(word);
  const name = suffix ? word.slice(0, suffix.index) : word;
  const field = orderAliases[name];

  if (field === undefined || !isOrderField(field) || (field === "random" && suffix)) {
    return word === "" ? "empty_value" : "unknown_value";
  }

  if (!suffix) {
    return { field, dir: orderDefaultDirection[field] };
  }

  return { field, dir: suffix[1] === "asc" ? "asc" : "desc" };
}

function parseBody(body: string, mode: Mode, rawText: string): Term {
  const colon = body.indexOf(":");
  const key = colon > 0 ? body.slice(0, colon).toLowerCase() : null;
  const value = colon > 0 ? body.slice(colon + 1) : "";

  if (key === "order") {
    if (mode !== "and") {
      return invalid("negated_order", rawText);
    }

    const order = parseOrder(value);

    return typeof order === "string" ? invalid(order, rawText) : { kind: "order", ...order };
  }

  const meta = key === null ? undefined : metaKeyAliases[key];

  if (meta !== undefined) {
    if (value.includes("*")) {
      return invalid("wildcard_in_metatag", rawText);
    }

    if (isNumericKey(meta)) {
      const test = parseNumberTest(value);

      if (typeof test === "string") {
        return invalid(test, rawText);
      }

      if (meta === "pool" && !(test.kind === "cmp" && test.op === "=")) {
        return invalid("bad_operator", rawText);
      }

      return { kind: "numeric", mode, key: meta, test };
    }

    const values = parseSetValues(meta, value);

    return typeof values === "string"
      ? invalid(values, rawText)
      : { kind: "set", mode, key: meta, values };
  }

  if (/^\*+$/.test(body)) {
    return invalid("bare_wildcard", rawText);
  }

  return { kind: "tag", mode, name: body.toLowerCase() };
}

function parseToken(token: RawToken): Term {
  const { text } = token;
  const mode: Mode = text.startsWith("-") ? "not" : text.startsWith("~") ? "or" : "and";
  const rest = mode === "and" ? text : text.slice(1);

  if (token.unterminated) {
    return invalid("unterminated_quote", text);
  }

  if (rest === "") {
    return invalid("empty_term", text);
  }

  if (rest.startsWith('"')) {
    const close = rest.indexOf('"', 1);

    if (close !== rest.length - 1) {
      return invalid("stray_quote", text);
    }

    const name = rest.slice(1, -1).trim().replace(/\s+/g, "_").toLowerCase();

    return name === "" ? invalid("empty_term", text) : { kind: "tag", mode, name };
  }

  if (rest.includes('"')) {
    return invalid("stray_quote", text);
  }

  if (rest.startsWith("-") || rest.startsWith("~")) {
    return invalid("bad_prefix", text);
  }

  return parseBody(rest, mode, text);
}

/** Parses Query text into terms. Total: bad pieces become `invalid` terms with their position, nothing throws. */
export function parse(text: string): ParseResult {
  const tokens = tokenize(text);
  const terms = tokens.map(parseToken);
  const spans = tokens.map((token) => token.span);
  const issues = terms.flatMap((term, index): ParseIssue[] => {
    const span = spans[index];

    return term.kind === "invalid" && span
      ? [{ index, reason: term.reason, text: term.text, span }]
      : [];
  });

  return { query: { terms }, spans, issues };
}
