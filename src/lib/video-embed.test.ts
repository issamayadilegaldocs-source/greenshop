import { describe, expect, it } from "vitest";
import { videoEmbedUrl } from "./video-embed";

describe("videoEmbedUrl", () => {
  it("turns YouTube and Vimeo links into embeds", () => {
    const yt = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(yt);
    expect(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ?t=3")).toBe(yt);
    expect(videoEmbedUrl("https://vimeo.com/123456")).toBe(
      "https://player.vimeo.com/video/123456?dnt=1",
    );
  });

  it("rejects anything else", () => {
    for (const bad of [null, "", "javascript:alert(1)", "https://evil.tn/youtu.be/dQw4w9WgXcQ"])
      expect(videoEmbedUrl(bad)).toBeNull();
  });
});
