declare const __APP_VERSION__: string | undefined;

/** Deployed commit, injected at build time (see vite.config.ts). */
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
