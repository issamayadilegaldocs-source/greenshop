import { describe, expect, it } from "vitest";
import { isFailedImport, refetchModules } from "./stale-assets";

describe("stale assets", () => {
  it("recognises a failed module load", () => {
    expect(isFailedImport(new TypeError("Failed to fetch dynamically imported module: x"))).toBe(
      true,
    );
    expect(isFailedImport(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isFailedImport(new Error("forbidden"))).toBe(false);
  });

  it("downloads the whole import graph again, without cache", async () => {
    const files: Record<string, string> = {
      "https://s/assets/route.js": 'import{a}from"./shell.js";const x=()=>import("./lazy.js")',
      "https://s/assets/shell.js": 'import"./deep-1.js";',
      "https://s/assets/deep-1.js": "",
      "https://s/assets/lazy.js": "",
    };
    const asked: string[] = [];
    const load = (async (url: string, init?: RequestInit) => {
      expect(init?.cache).toBe("reload");
      asked.push(url);
      return new Response(files[url] ?? "", { status: url in files ? 200 : 404 });
    }) as typeof fetch;
    await refetchModules(["https://s/assets/route.js"], load);
    expect(asked.sort()).toEqual(Object.keys(files).sort());
  });
});
