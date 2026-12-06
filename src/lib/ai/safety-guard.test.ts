// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("F-46: AI safety invariant — AI modules never mutate prices, stock, or orders directly", () => {
  it("contains zero direct writes to products, inventory, or orders in src/lib/ai/", () => {
    const aiDir = path.resolve(__dirname);
    const files = fs.readdirSync(aiDir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const forbidden =
      /\.from\(\s*["'](products|product_variants|inventory|orders)["']\s*\)\s*\.\s*(insert|update|delete|upsert)/;
    for (const file of files) {
      const content = fs.readFileSync(path.join(aiDir, file), "utf8");
      expect(content, `Direct catalog/order mutation found in src/lib/ai/${file}`).not.toMatch(
        forbidden,
      );
    }
  });
});
