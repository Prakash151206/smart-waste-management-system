export interface PickupFeedback {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

async function feedbackRequest<T>(pickupId: string, method: "GET" | "POST", body?: { rating: number; comment: string }) {
  const response = await fetch(`/api/addons/feedback/${encodeURIComponent(pickupId)}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(result?.error ?? `Feedback request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export const feedbackApi = {
  get: (pickupId: string) => feedbackRequest<{ feedback: PickupFeedback | null }>(pickupId, "GET"),
  submit: (pickupId: string, rating: number, comment: string) =>
    feedbackRequest<{ feedback: PickupFeedback }>(pickupId, "POST", { rating, comment })
};
