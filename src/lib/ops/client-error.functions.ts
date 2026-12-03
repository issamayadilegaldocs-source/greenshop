import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { serviceClient } from "@/lib/notifications/outbox.server";
import { enforceRateLimit } from "@/lib/rate-limit.server";
import { recordServerError } from "./error-log.server";

const input = z.object({
  path: z.string().startsWith("/").max(300),
  message: z.string().min(1).max(1000),
});

/** Journals a browser error: message and path only, scrubbed, no visitor identifier. */
export const reportClientError = createServerFn({ method: "POST" })
  .inputValidator((v: z.input<typeof input>) => input.parse(v))
  .handler(async ({ data }) => {
    const sb = serviceClient();
    if (!sb) return;
    await enforceRateLimit(sb, "form", 20, 600);
    // The "/navigateur" prefix tells these apart from server errors in the journal.
    await recordServerError(data.message, `http://x/navigateur${data.path}`);
  });
