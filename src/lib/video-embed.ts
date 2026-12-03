/** Embeddable player address for a product video; only YouTube and Vimeo (see the CSP frame-src). */
export function videoEmbedUrl(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  const yt = v.match(
    /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/,
  );
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vimeo = v.match(/^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?![\w])/);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` : null;
}
