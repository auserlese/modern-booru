/** Placeholder until the Query language ships (ADR 0006): the AST the parser and per-Source compilers will share. */
export type Query = {
  readonly terms: readonly string[];
};

export function parseQuery(input: string): Query {
  return { terms: input.split(/\s+/).filter(Boolean) };
}
