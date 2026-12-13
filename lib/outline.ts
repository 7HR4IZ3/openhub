/**
 * A file's outline (F43): its functions, types and the like, found line by
 * line with a regular expression per language. It is a quick guide, not a
 * parser, so it errs towards leaving things out. Pure and runtime-agnostic:
 * the reader computes it on the server from the file's text.
 */

export type SymbolKind =
  "function" | "method" | "class" | "interface" | "type" | "enum" | "struct" | "trait" | "impl" | "module" | "const";

export type OutlineSymbol = {
  name: string;
  kind: SymbolKind;
  /** 1-based. */
  line: number;
  /** 0 at the top level, 1 inside a class, impl and so on. */
  depth: number;
};

/** At most this many symbols; a generated file can declare thousands. */
export const MAX_SYMBOLS = 500;

type Rule = { re: RegExp; kind: SymbolKind; container?: boolean; nested?: boolean; top?: boolean };

const ID = "[A-Za-z_$][\\w$]*";

const TS: Rule[] = [
  {
    re: new RegExp(`^(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?class\\s+(${ID})`),
    kind: "class",
    container: true,
  },
  {
    re: new RegExp(`^(?:export\\s+)?(?:declare\\s+)?interface\\s+(${ID})`),
    kind: "interface",
    container: true,
  },
  { re: new RegExp(`^(?:export\\s+)?(?:declare\\s+)?type\\s+(${ID})\\s*(?:<[^=]*>)?\\s*=`), kind: "type" },
  { re: new RegExp(`^(?:export\\s+)?(?:declare\\s+)?(?:const\\s+)?enum\\s+(${ID})`), kind: "enum" },
  { re: new RegExp(`^(?:export\\s+)?(?:declare\\s+)?(?:namespace|module)\\s+(${ID})`), kind: "module" },
  {
    re: new RegExp(`^(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(${ID})`),
    kind: "function",
  },
  {
    // const handler = async (req) => …, const f = function …, const C = memo(…) stays out.
    re: new RegExp(
      `^(?:export\\s+)?(?:const|let|var)\\s+(${ID})\\s*(?::[^=]+)?=\\s*(?:async\\s+)?(?:function\\b|(?:<[^>]*>\\s*)?\\([^)]*\\)\\s*(?::[^=]+)?=>|${ID}\\s*=>)`,
    ),
    kind: "function",
    top: true,
  },
  {
    re: new RegExp(
      `^(?:(?:public|private|protected|static|async|readonly|override|abstract|get|set)\\s+)*\\*?\\s*(#?${ID})\\s*(?:<[^>]*>)?\\s*\\([^;]*$`,
    ),
    kind: "method",
    nested: true,
  },
];

const PYTHON: Rule[] = [
  { re: /^class\s+([A-Za-z_]\w*)/, kind: "class", container: true },
  { re: /^(?:async\s+)?def\s+([A-Za-z_]\w*)/, kind: "function" },
];

const GO: Rule[] = [
  { re: /^func\s+\([^)]*\)\s*([A-Za-z_]\w*)/, kind: "method" },
  { re: /^func\s+([A-Za-z_]\w*)/, kind: "function" },
  { re: /^type\s+([A-Za-z_]\w*)\s+struct\b/, kind: "struct" },
  { re: /^type\s+([A-Za-z_]\w*)\s+interface\b/, kind: "interface" },
  { re: /^type\s+([A-Za-z_]\w*)\b/, kind: "type" },
];

const RUST: Rule[] = [
  { re: /^(?:pub(?:\([^)]*\))?\s+)?struct\s+([A-Za-z_]\w*)/, kind: "struct" },
  { re: /^(?:pub(?:\([^)]*\))?\s+)?enum\s+([A-Za-z_]\w*)/, kind: "enum" },
  { re: /^(?:pub(?:\([^)]*\))?\s+)?(?:unsafe\s+)?trait\s+([A-Za-z_]\w*)/, kind: "trait", container: true },
  { re: /^(?:pub(?:\([^)]*\))?\s+)?type\s+([A-Za-z_]\w*)/, kind: "type" },
  { re: /^(?:pub(?:\([^)]*\))?\s+)?mod\s+([A-Za-z_]\w*)/, kind: "module", container: true },
  { re: /^(?:unsafe\s+)?impl(?:\s*<[^{]*?>)?\s+([^{]+?)\s*(?:where\b[^{]*)?\{?\s*$/, kind: "impl", container: true },
  {
    re: /^(?:pub(?:\([^)]*\))?\s+)?(?:default\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+"[^"]*"\s+)?fn\s+([A-Za-z_]\w*)/,
    kind: "function",
  },
  { re: /^macro_rules!\s*([A-Za-z_]\w*)/, kind: "function" },
];

const JAVA: Rule[] = [
  {
    re: /^(?:(?:public|private|protected|static|final|abstract|sealed|non-sealed)\s+)*(?:class|record)\s+([A-Za-z_]\w*)/,
    kind: "class",
    container: true,
  },
  {
    re: /^(?:(?:public|private|protected|static|sealed)\s+)*@?interface\s+([A-Za-z_]\w*)/,
    kind: "interface",
    container: true,
  },
  { re: /^(?:(?:public|private|protected|static)\s+)*enum\s+([A-Za-z_]\w*)/, kind: "enum", container: true },
  {
    re: /^(?:(?:public|private|protected|static|final|abstract|synchronized|native|default)\s+)*(?:<[^>]+>\s+)?[\w<>[\],.?\s]+?\s+([A-Za-z_]\w*)\s*\([^;]*$/,
    kind: "method",
    nested: true,
  },
];

const RUBY: Rule[] = [
  { re: /^class\s+([A-Z][\w:]*)/, kind: "class", container: true },
  { re: /^module\s+([A-Z][\w:]*)/, kind: "module", container: true },
  { re: /^def\s+((?:self\.)?[A-Za-z_]\w*[?!=]?)/, kind: "function" },
];

const RULES: Record<string, Rule[]> = {
  typescript: TS,
  tsx: TS,
  javascript: TS,
  jsx: TS,
  python: PYTHON,
  go: GO,
  rust: RUST,
  java: JAVA,
  ruby: RUBY,
};

/** Languages with an outline. */
export function hasOutline(language: string | null): boolean {
  return !!language && language in RULES;
}

/** Words that look like a method call at the start of a line but aren't declarations. */
const NOT_METHODS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "function",
  "await",
  "new",
  "throw",
  "super",
  "this",
  "else",
  "do",
  "try",
  "typeof",
  "delete",
  "void",
  "yield",
  "synchronized",
]);

const BLOCK_COMMENT = new Set(["typescript", "tsx", "javascript", "jsx", "go", "rust", "java"]);

function indentOf(line: string): number {
  let n = 0;
  for (const ch of line) {
    if (ch === " ") n += 1;
    else if (ch === "\t") n += 4;
    else break;
  }
  return n;
}

/** The outline of `text`, in line order. Empty for languages without rules. */
export function outlineSymbols(text: string, language: string | null): OutlineSymbol[] {
  const rules = language ? RULES[language] : undefined;
  if (!rules) return [];
  const python = language === "python";
  const ruby = language === "ruby";
  const out: OutlineSymbol[] = [];
  // Open containers: the indent of the line that opened them, and of their members once seen.
  const stack: { indent: number; member: number | null; kind: SymbolKind }[] = [];
  let inComment = false;
  let inDocstring: string | null = null;
  const lines = text.split(/\r\n|\r|\n/);

  for (let i = 0; i < lines.length && out.length < MAX_SYMBOLS; i++) {
    const raw = lines[i]!;
    const trimmed = raw.trim();
    if (trimmed === "") continue;

    if (inDocstring) {
      if (trimmed.includes(inDocstring)) inDocstring = null;
      continue;
    }
    if (python) {
      const quote = trimmed.startsWith('"""') ? '"""' : trimmed.startsWith("'''") ? "'''" : null;
      if (quote && !trimmed.slice(3).includes(quote)) {
        inDocstring = quote;
        continue;
      }
    }
    if (inComment) {
      if (trimmed.includes("*/")) inComment = false;
      continue;
    }
    if (language && BLOCK_COMMENT.has(language) && trimmed.startsWith("/*")) {
      if (!trimmed.includes("*/")) inComment = true;
      continue;
    }
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    // Comments in Python and Ruby, attributes in Rust; a TypeScript `#private` method is kept.
    if (trimmed.startsWith("#") && (python || ruby || trimmed.startsWith("#["))) continue;
    if (trimmed.startsWith("@")) continue;

    const indent = indentOf(raw);
    // Leaving containers: a line at or left of the indent that opened them.
    while (stack.length > 0 && indent <= stack[stack.length - 1]!.indent) stack.pop();
    if (/^[}\])]/.test(trimmed) || (ruby && trimmed === "end")) continue;

    const parent = stack[stack.length - 1];
    if (parent && parent.member === null) parent.member = indent;
    // Symbols sit at the top level or directly inside a container, never inside a body.
    const atLevel = parent ? indent === parent.member : indent === 0;
    if (!atLevel) continue;

    const depth = stack.length;
    const inType = !!parent && ["class", "interface", "enum"].includes(parent.kind);
    for (const rule of rules) {
      if (rule.nested && !inType) continue;
      if (rule.top && depth > 0) continue;
      const m = rule.re.exec(trimmed);
      if (!m || !m[1]) continue;
      const name = m[1].replace(/\s+/g, " ").trim();
      if (rule.kind === "method" && NOT_METHODS.has(name)) continue;
      if (rule.nested && !/[{(,]\s*$|=>\s*\{?\s*$|\)\s*(?::[^{]*)?\{?\s*$/.test(trimmed)) continue;
      const kind: SymbolKind = rule.kind === "function" && depth > 0 ? "method" : rule.kind;
      out.push({ name, kind, line: i + 1, depth: Math.min(depth, 3) });
      if (rule.container) stack.push({ indent, member: null, kind: rule.kind });
      break;
    }
  }
  return out;
}
