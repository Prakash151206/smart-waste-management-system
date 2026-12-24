import type { Address, MunicipalOffice, NotificationItem, Pickup, Reward, User, WasteCategory } from "./types";

const apiBase = "/api";

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers
    }
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new ApiError(body?.error ?? `Request failed (${response.status}).`, response.status);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export const api = {
  currentUser: async () => {
    try {
      return await request<{ user: User }>("/auth/me");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        return { user: null };
      }
      throw error;
    }
  },
  login: (email: string, password: string) =>
    request<{ user: User }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  register: (fullName: string, email: string, password: string) =>
    request<{ user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ fullName, email, password })
    }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  categories: () => request<{ categories: WasteCategory[] }>("/pickups/categories"),
  availability: (date: string, area: string) =>
    request<{ slots: Array<{ timeSlot: string; available: boolean }> }>(`/pickups/availability?${new URLSearchParams({ date, area })}`),
  pickups: () => request<{ pickups: Pickup[] }>("/pickups"),
  pickup: (id: string) => request<{ pickup: Pickup }>(`/pickups/${encodeURIComponent(id)}`),
  createPickup: (input: {
    requestedDate: string;
    timeSlot: string;
    estimatedWeightKg: number;
    notes?: string;
    addressId?: string;
    address?: Omit<Address, "id" | "latitude" | "longitude"> & { latitude?: number; longitude?: number };
    location: { latitude: number; longitude: number };
    categoryIds: string[];
  }) => request<{ pickup: Pickup }>("/pickups", { method: "POST", body: JSON.stringify(input) }),
  uploadPickupPhoto: async (id: string, photo: File) => {
    const form = new FormData();
    form.append("photo", photo);
    const response = await fetch(`${apiBase}/pickups/${encodeURIComponent(id)}/photo`, {
      method: "POST",
      credentials: "include",
      body: form
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string } | null;
      throw new ApiError(body?.error ?? `Photo upload failed (${response.status}).`, response.status);
    }
    return response.json() as Promise<{ message: string }>;
  },
  completePickup: async (id: string, photo: File) => {
    const form = new FormData();
    form.append("photo", photo);
    const response = await fetch(`${apiBase}/pickups/${encodeURIComponent(id)}/complete`, {
      method: "POST",
      credentials: "include",
      body: form
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string } | null;
      throw new ApiError(body?.error ?? `Completion photo upload failed (${response.status}).`, response.status);
    }
    return response.json() as Promise<{ message: string }>;
  },
  reschedule: (id: string, requestedDate: string, timeSlot: string) =>
    request<{ pickup: Pickup }>(`/pickups/${encodeURIComponent(id)}/reschedule`, {
      method: "PATCH",
      body: JSON.stringify({ requestedDate, timeSlot })
    }),
  cancelPickup: (id: string) =>
    request<{ message: string }>(`/pickups/${encodeURIComponent(id)}/cancel`, { method: "PATCH" }),
  updatePickupStatus: (id: string, status: "ON_THE_WAY" | "COLLECTED") =>
    request<{ message: string }>(`/pickups/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    }),
  guide: (query: string, categoryId?: string) =>
    request<{ items: Array<{ id: string; name: string; recyclable: boolean; preparation: string; searchTerms: string; category: WasteCategory }> }>(
      `/guide?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(categoryId ? { categoryId } : {}) })}`
    ),
  rewards: () => request<{ rewards: Reward[]; pointsBalance: number }>("/rewards"),
  ledger: () => request<{ transactions: Array<{ id: string; type: string; points: number; description: string; createdAt: string }> }>("/rewards/ledger"),
  redemptions: () => request<{ redemptions: Array<{ id: string; points: number; status: string; createdAt: string; reward: Reward }> }>("/rewards/redemptions"),
  leaderboard: () => request<{ participants: Array<{ id: string; fullName: string; pointsBalance: number; rank: number }> }>("/rewards/leaderboard"),
  redeem: (id: string) => request<{ redemption: { id: string } }>(`/rewards/${encodeURIComponent(id)}/redeem`, { method: "POST" }),
  centerPickups: () => request<{ pickups: Pickup[]; center: { id: string; name: string } }>("/center/pickups"),
  centerMaterials: () =>
    request<{ center: { acceptedMaterials: Array<{ wasteCategoryId: string }> }; categories: WasteCategory[] }>("/center/materials"),
  updateCenterMaterials: (categoryIds: string[]) =>
    request<{ message: string }>("/center/materials", { method: "PUT", body: JSON.stringify({ categoryIds }) }),
  verifyPickup: (id: string, items: Array<{ id: string; verifiedWeightKg: number }>) =>
    request<{ message: string; pointsAwarded: number }>(`/center/pickups/${encodeURIComponent(id)}/verify`, {
      method: "POST",
      body: JSON.stringify({ items })
    }),
  adminUsers: (role?: string) =>
    request<{ users: User[] }>(`/admin/users${role ? `?role=${encodeURIComponent(role)}` : ""}`),
  adminSummary: () => request<{ usersByRole: Record<string, number> }>("/admin/summary"),
  setUserActive: (id: string, isActive: boolean) =>
    request<{ message: string }>(`/admin/users/${encodeURIComponent(id)}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
  updateUser: (id: string, input: { fullName?: string; email?: string; role?: "USER" | "MUNICIPAL" | "ADMIN"; isActive?: boolean; password?: string; municipalOfficeId?: string | null }) =>
    request<{ user: User; message: string }>(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteUser: (id: string) =>
    request<{ message: string }>(`/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
  municipalOffices: () =>
    request<{ offices: MunicipalOffice[] }>("/admin/offices"),
  createMunicipalOffice: (input: Omit<MunicipalOffice, "id" | "createdAt" | "updatedAt" | "_count">) =>
    request<{ office: MunicipalOffice; message: string }>("/admin/offices", { method: "POST", body: JSON.stringify(input) }),
  updateMunicipalOffice: (id: string, input: Partial<Omit<MunicipalOffice, "id" | "createdAt" | "updatedAt" | "_count">>) =>
    request<{ office: MunicipalOffice; message: string }>(`/admin/offices/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteMunicipalOffice: (id: string) =>
    request<{ message: string }>(`/admin/offices/${encodeURIComponent(id)}`, { method: "DELETE" }),
  adminCollectors: () => request<{ collectors: Array<Pick<User, "id" | "fullName" | "email">> }>("/admin/collectors"),
  adminCenters: () => request<{ centers: Array<{ id: string; name: string }> }>("/admin/centers"),
  assignPickup: (id: string, collectorId: string, recyclingCenterId: string) =>
    request<{ message: string }>(`/admin/pickups/${encodeURIComponent(id)}/assign`, {
      method: "POST",
      body: JSON.stringify({ collectorId, recyclingCenterId })
    }),
  createUser: (input: { fullName: string; email: string; password: string; role: "MUNICIPAL" | "ADMIN"; municipalOfficeId?: string }) =>
    request<{ user: User }>("/users", { method: "POST", body: JSON.stringify(input) }),
  setPointRate: (id: string, pointRate: number) =>
    request<{ message: string }>(`/admin/categories/${encodeURIComponent(id)}/rate`, { method: "PATCH", body: JSON.stringify({ pointRate }) }),
  createReward: (input: Pick<Reward, "name" | "description" | "pointsCost">) =>
    request<{ reward: Reward }>("/rewards", { method: "POST", body: JSON.stringify(input) }),
  updateReward: (id: string, input: Partial<Pick<Reward, "name" | "description" | "pointsCost" | "active">>) =>
    request<{ message: string }>(`/rewards/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  report: (filters: { from: string; to: string; area: string }) =>
    request<{ totalPickups: number; pendingRequests: number; activeHouseholds: number; totalKg: number; collectedByCategory: Array<{ category: string; kilograms: number }> }>(
      `/admin/reports?${new URLSearchParams(filters)}`
    ),
  reportCsvUrl: (filters: { from: string; to: string; area: string }) =>
    `${apiBase}/admin/reports.csv?${new URLSearchParams(filters)}`,
  profile: () => request<{ user: User & { addresses: Address[] } }>("/profile"),
  updateProfile: (input: { fullName?: string; leaderboardOptIn?: boolean }) => request<{ user: User }>("/profile", { method: "PATCH", body: JSON.stringify(input) }),
  notifications: () => request<{ notifications: NotificationItem[] }>("/notifications"),
  markNotificationRead: (id: string) =>
    request<{ message: string }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" })
};
