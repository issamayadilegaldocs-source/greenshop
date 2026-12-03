import type { QueryClient } from "@tanstack/react-query";

/**
 * Route guards run on every click and hover. This keeps their answer for a minute, per access
 * token, so MFA verification, sign-out and sign-in all ask again. Throw to refuse: failures are
 * not cached. These are interface gates only; the database enforces every right itself.
 */
export function sessionCheck<T>(
  client: QueryClient,
  name: string,
  token: string,
  load: () => Promise<T>,
): Promise<T> {
  return client.fetchQuery({
    queryKey: ["session-check", name, token],
    queryFn: load,
    staleTime: 60_000,
    retry: false,
  });
}
