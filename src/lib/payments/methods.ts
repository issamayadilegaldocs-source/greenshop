/** Gateways with a real payment flow. Paymee and ClicToPay stay refused until theirs exists. */
export const ONLINE_METHODS = ["flouci", "konnect"] as const;
export type OnlineMethod = (typeof ONLINE_METHODS)[number];

export const isOnlineMethod = (value: unknown): value is OnlineMethod =>
  (ONLINE_METHODS as readonly unknown[]).includes(value);
