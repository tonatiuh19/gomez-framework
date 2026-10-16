import Ably from "ably";
import { api } from "@/lib/api";

let sharedRealtime: Ably.Realtime | null = null;

type AblyTokenRequest = Ably.TokenDetails | Ably.TokenRequest | string;

async function fetchTokenRequest(): Promise<AblyTokenRequest> {
  const { data } = await api.get<{ tokenRequest: AblyTokenRequest }>(
    "/admin/me/ably-token",
  );
  return data.tokenRequest;
}

/** Singleton Ably Realtime client (cookie auth via token endpoint). */
export function getAblyRealtime(): Ably.Realtime {
  if (!sharedRealtime) {
    sharedRealtime = new Ably.Realtime({
      authCallback: (_params, callback) => {
        void fetchTokenRequest()
          .then((tokenRequest) => callback(null, tokenRequest))
          .catch((err: unknown) => {
            const message =
              err instanceof Error ? err.message : String(err ?? "Ably auth failed");
            callback(message, null);
          });
      },
    });
  }
  return sharedRealtime;
}

export function adminConversationsChannelName(adminUserId: number): string {
  return `admin:${adminUserId}:conversations`;
}

export function subscribeAdminConversations(
  adminUserId: number,
  onEvent: (eventName: string, data: unknown) => void,
): () => void {
  const client = getAblyRealtime();
  const channel = client.channels.get(adminConversationsChannelName(adminUserId));
  const handler = (message: Ably.Message) => {
    onEvent(message.name ?? "message", message.data);
  };
  void channel.subscribe(handler);
  return () => {
    channel.unsubscribe(handler);
  };
}

export function closeAblyRealtime(): void {
  if (sharedRealtime) {
    sharedRealtime.close();
    sharedRealtime = null;
  }
}
