export type UserRole = "ADMIN" | "USER" | "MUNICIPAL";

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive?: boolean;
  pointsBalance?: number;
  leaderboardOptIn?: boolean;
  createdAt: string;
  municipalOfficeId?: string | null;
}

export interface WasteCategory {
  id: string;
  name: string;
  slug: string;
  pointRate: number;
}

export interface Address {
  id: string;
  label: string;
  street: string;
  area: string;
  city: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
}

export type PickupStatus = "REQUESTED" | "ASSIGNED" | "ON_THE_WAY" | "COLLECTED" | "COMPLETED" | "VERIFIED" | "CANCELLED";

export interface PickupItem {
  id: string;
  wasteCategoryId: string;
  verifiedWeightKg: number | null;
  wasteCategory: WasteCategory;
}

export interface Pickup {
  id: string;
  status: PickupStatus;
  requestedDate: string;
  timeSlot: string;
  estimatedWeightKg: number;
  notes: string | null;
  photoPath: string | null;
  completionPhotoPath: string | null;
  householdId: string;
  addressId: string;
  assignedCollectorId: string | null;
  recyclingCenterId: string | null;
  address: Address;
  items: PickupItem[];
  history: Array<{
    id: string;
    status: PickupStatus;
    note: string | null;
    createdAt: string;
    actor?: { fullName: string } | null;
  }>;
  household?: Pick<User, "id" | "fullName" | "email">;
  assignedCollector?: Pick<User, "id" | "fullName" | "email"> | null;
}

export interface Reward {
  id: string;
  name: string;
  description: string;
  pointsCost: number;
  active: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export interface MunicipalOffice {
  id: string;
  name: string;
  department: string;
  address: string;
  phone: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { users: number };
}
