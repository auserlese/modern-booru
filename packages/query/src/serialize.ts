import {
  type Mode,
  type NumberTest,
  type OrderTerm,
  type Query,
  type Term,
  orderDefaultDirection,
} from "./ast";
import { metaKeyAliases } from "./meta";

const modePrefix: Record<Mode, string> = { and: "", not: "-", or: "~" };

export function serializeNumberTest(test: NumberTest): string {
  if (test.kind === "range") {
    return `${test.min ?? ""}..${test.max ?? ""}`;
  }

  return test.op === "=" ? String(test.value) : `${test.op}${test.value}`;
}

export function serializeOrder({ field, dir }: Pick<OrderTerm, "field" | "dir">): string {
  return dir === orderDefaultDirection[field] ? `order:${field}` : `order:${field}_${dir}`;
}

/** A tag that would read back as something else (a metatag, a prefix) is quoted so it stays a tag. */
function tagText(name: string): string {
  const key = name.includes(":") ? name.slice(0, name.indexOf(":")).toLowerCase() : null;
  const ambiguous =
    /^[-~]/.test(name) ||
    key === "order" ||
    (key !== null && key in metaKeyAliases) ||
    /^\*+$/.test(name);
  const safe = name.replace(/\s+/g, "_").replaceAll('"', "");

  return ambiguous ? `"${safe}"` : safe;
}

export function serializeTerm(term: Term): string {
  switch (term.kind) {
    case "tag":
      return `${modePrefix[term.mode]}${tagText(term.name)}`;
    case "numeric":
      return `${modePrefix[term.mode]}${term.key}:${serializeNumberTest(term.test)}`;
    case "set":
      return `${modePrefix[term.mode]}${term.key}:${term.values.join(",")}`;
    case "order":
      return serializeOrder(term);
    default:
      return term.text;
  }
}

/** Canonical text: one space between terms, lowercase tags, underscores for spaces, normalized operators. */
export function serialize(query: Query): string {
  return query.terms.map(serializeTerm).join(" ");
}
