import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Queries written behind `as any` escape the type checker: a wrong column only fails in production.
 * This checks every literal `.from(table)` select and filter against the generated types.
 */
const types = readFileSync("src/integrations/supabase/types.ts", "utf8").replace(/\r/g, "");
const tables = new Map<string, Set<string>>();
for (const m of types.matchAll(/^ {6}(\w+): \{\n {8}Row: \{(.*?)\n {8}\}/gms)) {
  tables.set(m[1]!, new Set([...m[2]!.matchAll(/^\s+(\w+)\??:/gm)].map((c) => c[1]!)));
}
// Tables whose migration is written but not applied yet: remove once the types are regenerated.
const PENDING = new Set(["delivery_campaigns"]);

function split(select: string): string[] {
  const out = [""];
  let depth = 0;
  for (const c of select) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && !depth) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

function check(table: string, select: string, bad: string[]) {
  for (const item of split(select)) {
    const embed = item.match(/^(?:\w+:(?!:))?([\w.]+)(?:!\w+)*\s*\((.*)\)$/s);
    if (embed) {
      const rel = embed[1]!;
      if (tables.has(rel)) check(rel, embed[2]!, bad);
      else if (!tables.get(table)!.has(rel)) bad.push(`${table} embeds ${rel}`);
      continue;
    }
    const col = item
      .replace(/^\w+:(?!:)/, "")
      .split(/::|->|\./)[0]!
      .trim();
    if (/^\w+$/.test(col) && col !== "count" && !tables.get(table)!.has(col)) {
      bad.push(`${table}.${col}`);
    }
  }
}

/** The text of the call chain that follows `.from(...)`. */
function chainAfter(source: string, start: number): string {
  let depth = 0;
  let end = start;
  for (; end < source.length; end++) {
    const c = source[end]!;
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) {
      if (--depth < 0) break;
    } else if ((c === ";" || c === ",") && !depth) break;
  }
  return source.slice(start, end);
}

describe("literal queries match the database", () => {
  it("names only existing tables and columns", () => {
    const bad: string[] = [];
    let checked = 0;
    for (const file of readdirSync("src", { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(file) || /test|types\.ts$/.test(file)) continue;
      const source = readFileSync(join("src", file), "utf8");
      for (const m of source.matchAll(/\.from\(\s*["'](\w+)["']\s*\)/g)) {
        if (/storage\s*$/.test(source.slice(Math.max(0, m.index - 20), m.index))) continue;
        const table = m[1]!;
        if (PENDING.has(table)) continue;
        if (!tables.has(table)) {
          bad.push(`${file}: unknown table ${table}`);
          continue;
        }
        checked++;
        const chain = chainAfter(source, m.index + m[0].length);
        const found: string[] = [];
        for (const s of chain.matchAll(/\.select\(\s*(["'`])(.*?)\1/gs)) {
          if (!s[2]!.includes("${")) check(table, s[2]!, found);
        }
        for (const f of chain.matchAll(
          /\.(?:eq|neq|gt|gte|lt|lte|in|is|ilike|like|order|not|contains)\(\s*["'](\w+)["']/g,
        )) {
          if (!tables.get(table)!.has(f[1]!)) found.push(`filter ${table}.${f[1]}`);
        }
        bad.push(...found.map((b) => `${file}: ${b}`));
      }
    }
    expect(checked).toBeGreaterThan(300);
    expect(bad).toEqual([]);
  });
});
