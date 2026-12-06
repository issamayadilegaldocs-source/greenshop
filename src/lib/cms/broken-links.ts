/**
 * F-14: Broken link and missing image checker for CMS homepage blocks & popups.
 */
export type CmsAuditIssue = {
  blockKey: string;
  field: string;
  issue: "empty_image" | "invalid_url" | "placeholder_text";
  value: string;
};

const PLACEHOLDER_RE = /(à renseigner|placeholder|lorem ipsum|example\.com)/i;

export function auditCmsBlocks(
  blocks: Array<{
    key: string;
    title_fr?: string | null;
    image_url?: string | null;
    cta_url?: string | null;
  }>,
): CmsAuditIssue[] {
  const issues: CmsAuditIssue[] = [];
  for (const b of blocks) {
    if (b.image_url !== undefined && b.image_url !== null && b.image_url.trim() === "") {
      issues.push({ blockKey: b.key, field: "image_url", issue: "empty_image", value: "" });
    } else if (
      b.image_url &&
      !b.image_url.startsWith("/") &&
      !/^https?:\/\//i.test(b.image_url.trim())
    ) {
      issues.push({
        blockKey: b.key,
        field: "image_url",
        issue: "invalid_url",
        value: b.image_url,
      });
    }
    if (b.cta_url && !b.cta_url.startsWith("/") && !/^https?:\/\//i.test(b.cta_url.trim())) {
      issues.push({
        blockKey: b.key,
        field: "cta_url",
        issue: "invalid_url",
        value: b.cta_url,
      });
    }
    if (b.title_fr && PLACEHOLDER_RE.test(b.title_fr)) {
      issues.push({
        blockKey: b.key,
        field: "title_fr",
        issue: "placeholder_text",
        value: b.title_fr,
      });
    }
  }
  return issues;
}
