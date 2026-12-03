import type { Db } from "./common.server";
import { startFlouciPayment } from "./flouci.server";
import { startKonnectPayment } from "./konnect.server";
import type { OnlineMethod } from "./methods";

const START = { flouci: startFlouciPayment, konnect: startKonnectPayment };

/** Payment page for an existing order, or null when the gateway cannot be reached. */
export const startOnlinePayment = (
  method: OnlineMethod,
  admin: Db,
  order: { reference: string; total: number },
): Promise<string | null> => START[method](admin, order);
