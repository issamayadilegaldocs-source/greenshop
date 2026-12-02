import { z } from "zod";

export const assistantMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1200),
});

export const assistantCartSummarySchema = z.object({
  itemCount: z.number().int().min(0).max(99),
  subtotalTnd: z.number().min(0).max(1_000_000),
  items: z
    .array(
      z.object({
        slug: z.string().max(120),
        name: z.string().max(160),
        variant: z.string().max(80).optional().nullable(),
        qty: z.number().int().min(1).max(99),
        unitPrice: z.number().min(0),
      }),
    )
    .max(10),
});

export const assistantRequestSchema = z.object({
  locale: z.enum(["fr", "ar"]).default("fr"),
  messages: z.array(assistantMessageSchema).min(1).max(14),
  currentPath: z.string().max(200).optional().nullable(),
  cartSummary: assistantCartSummarySchema.optional().nullable(),
});

export type AssistantMessage = z.output<typeof assistantMessageSchema>;
export type AssistantCartSummary = z.output<typeof assistantCartSummarySchema>;
export type AssistantRequestRaw = z.input<typeof assistantRequestSchema>;

export type AssistantVariantOption = {
  id: string;
  sku: string;
  labelFr: string;
  labelAr: string;
  price: number;
  promo_price: number | null;
  available: number;
};

export type AssistantProductCard = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  category_fr: string | null;
  category_ar: string | null;
  price: number;
  promo_price: number | null;
  image: string | null;
  in_stock: boolean;
  defaultVariantId: string | null;
  variantLabelFr: string;
  variantLabelAr: string;
  variants?: AssistantVariantOption[];
};

export type AssistantOrderCard = {
  order_number: string;
  status: string;
  total: number;
  city: string | null;
  created_at: string;
  items_summary: string | null;
  source: "my_orders" | "tracked";
};

export type AssistantReplyResponse =
  | {
      ok: true;
      mode: "openai" | "smart_catalog";
      reply: string;
      replyId: string;
      products: AssistantProductCard[];
      orders: AssistantOrderCard[];
      quickReplies: string[];
      toolsUsed?: string[];
    }
  | {
      ok: false;
      error: string;
    };
