import { describe, expect, test } from "vitest";
import { hasOutline, MAX_SYMBOLS, outlineSymbols } from "@/lib/outline";

const brief = (text: string, lang: string) =>
  outlineSymbols(text, lang).map((s) => `${s.depth}:${s.kind}:${s.name}@${s.line}`);

describe("outline (F43)", () => {
  test("TypeScript: declarations, arrow functions and class members, not bodies", () => {
    const ts = [
      "import { x } from './x';",
      "/**",
      " * class NotThis {}",
      " */",
      "export interface Options {",
      "  depth: number;",
      "}",
      "export type Id = string;",
      "export enum Mode { A, B }",
      "export async function load(path: string): Promise<void> {",
      "  const inner = () => 1;",
      "  function hidden() {}",
      "  if (x) {",
      "  }",
      "}",
      "export const handler = async (req: Request) => {",
      "  return req;",
      "};",
      "const VALUE = 3;",
      "export default class Parser<T> extends Base {",
      "  private cache = new Map();",
      "  constructor(readonly src: string) {",
      "    super();",
      "  }",
      "  async parse(input: string): Promise<T> {",
      "    if (input) {",
      "      return this.parse(input);",
      "    }",
      "  }",
      "  #reset() {",
      "  }",
      "  get size(): number {",
      "    return 0;",
      "  }",
      "}",
    ].join("\n");
    expect(brief(ts, "typescript")).toEqual([
      "0:interface:Options@5",
      "0:type:Id@8",
      "0:enum:Mode@9",
      "0:function:load@10",
      "0:function:handler@16",
      "0:class:Parser@20",
      "1:method:constructor@22",
      "1:method:parse@25",
      "1:method:#reset@30",
      "1:method:size@32",
    ]);
  });

  test("Python: classes, methods and functions, skipping docstrings and nested defs", () => {
    const py = [
      '"""Module docstring',
      "class Fake:",
      '"""',
      "import os",
      "",
      "@dataclass",
      "class Config:",
      '    """A config."""',
      "    name: str",
      "",
      "    def load(self):",
      "        def helper():",
      "            pass",
      "        return 1",
      "",
      "    async def save(self):",
      "        pass",
      "",
      "def main():",
      "    pass",
    ].join("\n");
    expect(brief(py, "python")).toEqual([
      "0:class:Config@7",
      "1:method:load@11",
      "1:method:save@16",
      "0:function:main@19",
    ]);
  });

  test("Go and Rust", () => {
    const go = [
      "package time",
      "type Duration int64",
      "type Timer struct {",
      "\tC <-chan Time",
      "}",
      "type Stringer interface {",
      "\tString() string",
      "}",
      "func (d Duration) String() string {",
      '\treturn ""',
      "}",
      "func ParseDuration(s string) (Duration, error) {",
      "}",
    ].join("\n");
    expect(brief(go, "go")).toEqual([
      "0:type:Duration@2",
      "0:struct:Timer@3",
      "0:interface:Stringer@6",
      "0:method:String@9",
      "0:function:ParseDuration@12",
    ]);

    const rs = [
      "#[derive(Debug)]",
      "pub struct Runtime {",
      "    handle: Handle,",
      "}",
      "pub(crate) enum Kind { A }",
      "pub trait Spawn {",
      "    fn spawn(&self);",
      "}",
      "impl<T: Send> Spawn for Pool<T> {",
      "    fn spawn(&self) {",
      "        fn inner() {}",
      "    }",
      "}",
      "pub async fn block_on<F: Future>(f: F) -> F::Output {",
      "}",
      "macro_rules! ready {",
      "}",
    ].join("\n");
    expect(brief(rs, "rust")).toEqual([
      "0:struct:Runtime@2",
      "0:enum:Kind@5",
      "0:trait:Spawn@6",
      "1:method:spawn@7",
      "0:impl:Spawn for Pool<T>@9",
      "1:method:spawn@10",
      "0:function:block_on@14",
      "0:function:ready@16",
    ]);
  });

  test("Java and Ruby", () => {
    const java = [
      "package a;",
      "public final class Cache<K, V> {",
      "    private final Map<K, V> map;",
      "    public Cache(int size) {",
      "    }",
      "    public V get(K key) {",
      "        if (key == null) {",
      "        }",
      "        return map.get(key);",
      "    }",
      "}",
    ].join("\n");
    expect(brief(java, "java")).toEqual(["0:class:Cache@2", "1:method:Cache@4", "1:method:get@6"]);

    const rb = [
      "module Rack",
      "  class Lint",
      "    def call(env)",
      "    end",
      "  end",
      "end",
      "def self.helper",
      "end",
    ].join("\n");
    expect(brief(rb, "ruby")).toEqual([
      "0:module:Rack@1",
      "1:class:Lint@2",
      "2:method:call@3",
      "0:function:self.helper@7",
    ]);
  });

  test("other languages have no outline, and long files are capped", () => {
    expect(hasOutline("typescript")).toBe(true);
    expect(hasOutline("haskell")).toBe(false);
    expect(hasOutline(null)).toBe(false);
    expect(outlineSymbols("fn main() {}", "haskell")).toEqual([]);
    const many = Array.from({ length: MAX_SYMBOLS + 50 }, (_, i) => `def f${i}():\n    pass`).join("\n");
    expect(outlineSymbols(many, "python")).toHaveLength(MAX_SYMBOLS);
  });
});
