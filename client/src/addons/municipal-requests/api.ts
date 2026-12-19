import type { Pickup } from "../../types";

export type MunicipalPickup = Pickup & {
  municipalAcceptance: { id: string; acceptedAt: string } | null;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/addons/municipal-requests${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers }
  });
  const body = await response.json() as { message?: unknown; error?: unknown };
  if (!response.ok) {
    throw new Error(typeof body.error === "string" ? body.error : `Request failed (${response.status}).`);
  }
  return body as T;
}

export const municipalRequests = () => request<{ pickups: MunicipalPickup[] }>("/requests");

export const acceptMunicipalPickup = (id: string) =>
  request<{ message: string }>(`/pickups/${encodeURIComponent(id)}/accept`, { method: "POST", body: "{}" });
