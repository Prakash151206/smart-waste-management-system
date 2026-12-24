import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { acceptMunicipalPickup, municipalRequests, type MunicipalPickup } from "./api";
import type { Pickup } from "../../types";

function pickupDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
}

function municipalStatusLabel(status: Pickup["status"]) {
  return {
    REQUESTED: "Requested",
    ASSIGNED: "Assigned",
    ON_THE_WAY: "On the way",
    COLLECTED: "Collected",
    COMPLETED: "Completed",
    VERIFIED: "Verified",
    CANCELLED: "Cancelled"
  }[status];
}

function mapsDirectionsUrl(pickup: Pickup) {
  const { address } = pickup;
  const destination = address.latitude !== null && address.longitude !== null
    ? `${address.latitude},${address.longitude}`
    : `${address.street}, ${address.area}, ${address.city}, ${address.postalCode}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}

function MunicipalRequestCard({
  pickup,
  collectors,
  centers
}: {
  pickup: MunicipalPickup;
  collectors: Array<{ id: string; fullName: string }>;
  centers: Array<{ id: string; name: string }>;
}) {
  const queryClient = useQueryClient();
  const [collectorId, setCollectorId] = useState("");
  const [centerId, setCenterId] = useState("");
  const accept = useMutation({
    mutationFn: () => acceptMunicipalPickup(pickup.id),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["municipal-requests"] }); }
  });
  const assign = useMutation({
    mutationFn: () => api.assignPickup(pickup.id, collectorId, centerId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["municipal-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["pickups"] })
      ]);
    }
  });

  return (
    <article className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-forest">{pickup.address.street}, {pickup.address.area}</h2>
          <p className="mt-1 text-sm text-slate-600">{pickup.address.city} · {pickupDate(pickup.requestedDate)} · {pickup.timeSlot}</p>
          <p className="mt-1 text-sm text-slate-600">Requested by {pickup.household?.fullName ?? "Household"} · estimated {pickup.estimatedWeightKg} kg</p>
        </div>
        <Link className="button-secondary px-3 py-2 text-sm" to={`/pickup/${pickup.id}`}>Request details</Link>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {pickup.items.map((item) => <span key={item.id} className="rounded-full bg-mint px-3 py-1 text-sm text-forest">{item.wasteCategory.name}</span>)}
      </div>
      {pickup.notes && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><span className="font-semibold">Household note:</span> {pickup.notes}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a className="font-semibold text-leaf underline" href={mapsDirectionsUrl(pickup)} target="_blank" rel="noopener noreferrer">Preview pickup location in Google Maps</a>
        {pickup.address.latitude !== null && pickup.address.longitude !== null && (
          <span className="text-xs text-slate-500">Pin: {pickup.address.latitude.toFixed(5)}, {pickup.address.longitude.toFixed(5)}</span>
        )}
      </div>
      {pickup.municipalAcceptance ? (
        <div className="mt-4 rounded-xl bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-900">Accepted by municipality · awaiting collection team</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <select className="field-input" aria-label={`Collector for ${pickup.id}`} value={collectorId} onChange={(event) => setCollectorId(event.target.value)}>
              <option value="">Select collector</option>
              {collectors.map((collector) => <option key={collector.id} value={collector.id}>{collector.fullName}</option>)}
            </select>
            <select className="field-input" aria-label={`Recycling center for ${pickup.id}`} value={centerId} onChange={(event) => setCenterId(event.target.value)}>
              <option value="">Select recycling center</option>
              {centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
            </select>
            <button className="button-primary px-4 py-2" disabled={assign.isPending || !collectorId || !centerId} onClick={() => assign.mutate()}>
              {assign.isPending ? "Assigning…" : "Assign collection team"}
            </button>
          </div>
          {assign.error && <p className="mt-2 text-sm text-red-800" role="alert">{assign.error.message}</p>}
        </div>
      ) : (
        <div className="mt-4">
          <button className="button-primary px-4 py-2" disabled={accept.isPending} onClick={() => accept.mutate()}>
            {accept.isPending ? "Accepting…" : "Accept request"}
          </button>
          {accept.error && <p className="mt-2 text-sm text-red-800" role="alert">{accept.error.message}</p>}
        </div>
      )}
    </article>
  );
}

export function MunicipalRequestsPage() {
  const pickups = useQuery({ queryKey: ["municipal-requests"], queryFn: municipalRequests });
  const collectors = useQuery({ queryKey: ["admin-collectors"], queryFn: api.adminCollectors });
  const centers = useQuery({ queryKey: ["admin-centers"], queryFn: api.adminCenters });
  const pending = pickups.data?.pickups ?? [];
  const loading = pickups.isPending || collectors.isPending || centers.isPending;
  const error = pickups.error || collectors.error || centers.error;

  return (
    <main className="page-shell py-10">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-leaf">Municipal control desk</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-forest">Public waste orders</h1>
          <p className="mt-2 max-w-2xl text-slate-600">Accept nearby pickup requests, then assign the most suitable collection team and recycling center.</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Waiting for action</p>
          <p className="mt-1 text-2xl font-bold text-forest">{loading ? "…" : pending.length}</p>
        </div>
      </div>
      {loading && <p className="py-8 text-center text-slate-600" role="status">Loading requests and staff…</p>}
      {error && <div className="rounded-xl bg-red-50 p-4 text-sm text-red-900" role="alert">{error.message}<button className="ml-2 font-semibold underline" onClick={() => { void pickups.refetch(); void collectors.refetch(); void centers.refetch(); }}>Try again</button></div>}
      {!loading && !error && !pending.length && <p className="rounded-xl border border-emerald-950/10 bg-white p-6 text-center text-slate-600">There are no public pickup requests awaiting acceptance or assignment.</p>}
      <div className="space-y-4">
        {pending.map((pickup) => (
          <MunicipalRequestCard key={pickup.id} pickup={pickup} collectors={collectors.data?.collectors ?? []} centers={centers.data?.centers ?? []} />
        ))}
      </div>
    </main>
  );
}

function CollectorRouteCard({ pickup }: { pickup: Pickup }) {
  const queryClient = useQueryClient();
  const [completionPhoto, setCompletionPhoto] = useState<File | null>(null);
  const complete = useMutation({
    mutationFn: (photo: File) => api.completePickup(pickup.id, photo),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pickups"] }),
        queryClient.invalidateQueries({ queryKey: ["municipal-requests"] })
      ]);
      setCompletionPhoto(null);
    }
  });
  return (
    <article className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-forest">{pickup.address.street}, {pickup.address.area}</h2>
          <p className="mt-1 text-sm text-slate-600">{pickup.address.city} · {pickupDate(pickup.requestedDate)} · {pickup.timeSlot}</p>
          <p className="mt-1 text-sm text-slate-600">Household: {pickup.household?.fullName ?? "Household"}</p>
        </div>
        <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-900">{municipalStatusLabel(pickup.status)}</span>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {pickup.address.latitude !== null && pickup.address.longitude !== null
          ? `Pickup pin: ${pickup.address.latitude.toFixed(5)}, ${pickup.address.longitude.toFixed(5)}`
          : "No map pin is saved; directions will use the address."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {pickup.items.map((item) => <span key={item.id} className="rounded-full bg-mint px-3 py-1 text-sm text-forest">{item.wasteCategory.name}</span>)}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <a className="button-primary px-4 py-2" href={mapsDirectionsUrl(pickup)} target="_blank" rel="noopener noreferrer">Get directions</a>
        <Link className="button-secondary px-4 py-2" to={`/pickup/${pickup.id}`}>Pickup details</Link>
      </div>
      {(pickup.status === "ON_THE_WAY" || pickup.status === "COLLECTED") && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="font-semibold text-forest">Cleaning completion photo</p>
          <p className="mt-1 text-sm text-slate-600">Upload proof after the waste is cleaned, then complete the task for admin approval.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="field-label">Photo<input className="field-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCompletionPhoto(event.target.files?.[0] ?? null)} /></label>
            <button className="button-primary px-4 py-2" disabled={complete.isPending || !completionPhoto} onClick={() => { if (completionPhoto) complete.mutate(completionPhoto); }}>
              {complete.isPending ? "Submitting…" : "Mark complete"}
            </button>
          </div>
          {complete.error && <p className="mt-2 text-sm text-red-800" role="alert">{complete.error.message}</p>}
        </div>
      )}
      {pickup.status === "COMPLETED" && pickup.completionPhotoPath && (
        <p className="mt-4 text-sm font-semibold text-emerald-800">
          Task complete. <a className="underline" href={`/api/pickups/${encodeURIComponent(pickup.id)}/completion-photo`} target="_blank" rel="noreferrer">View photo proof</a>
        </p>
      )}
    </article>
  );
}

export function CollectorRoutePage() {
  const tasks = useQuery({ queryKey: ["pickups"], queryFn: api.pickups });
  const routePickups = tasks.data?.pickups.filter((pickup) =>
    pickup.status === "ASSIGNED" || pickup.status === "ON_THE_WAY" || pickup.status === "COLLECTED"
  ) ?? [];
  const recentOrders = [...(tasks.data?.pickups ?? [])].sort((a, b) => {
    const aTime = a.history.at(-1)?.createdAt ?? a.requestedDate;
    const bTime = b.history.at(-1)?.createdAt ?? b.requestedDate;
    return new Date(bTime).getTime() - new Date(aTime).getTime();
  });

  return (
    <main className="page-shell py-10">
      <div className="mb-7">
        <p className="text-sm font-semibold text-leaf">Collection team</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-forest">My pickup routes</h1>
        <p className="mt-2 max-w-2xl text-slate-600">Open directions to the exact pickup pin saved by the household. If no pin is available, directions use the street address.</p>
      </div>
      {tasks.isPending && <p className="py-8 text-center text-slate-600" role="status">Loading assigned pickups…</p>}
      {tasks.error && <p className="rounded-xl bg-red-50 p-4 text-sm text-red-900" role="alert">{tasks.error.message}<button className="ml-2 font-semibold underline" onClick={() => void tasks.refetch()}>Try again</button></p>}
      {!tasks.isPending && !tasks.error && !routePickups.length && <p className="rounded-xl border border-emerald-950/10 bg-white p-6 text-center text-slate-600">No assigned pickups are ready for a route.</p>}
      <div className="space-y-4">
        {routePickups.map((pickup) => <CollectorRouteCard key={pickup.id} pickup={pickup} />)}
      </div>
      <div className="mt-10">
        <div className="mb-4">
          <p className="text-sm font-semibold text-leaf">Past to present</p>
          <h2 className="mt-1 text-2xl font-bold text-forest">Recent activity</h2>
          <p className="mt-1 text-sm text-slate-600">All orders assigned to you, newest activity first.</p>
        </div>
        {!tasks.isPending && !tasks.error && !recentOrders.length && (
          <p className="rounded-xl border border-emerald-950/10 bg-white p-6 text-center text-slate-600">No recent orders to show.</p>
        )}
        <div className="space-y-3">
          {recentOrders.map((pickup) => {
            const latestUpdate = pickup.history.at(-1);
            return (
              <article key={pickup.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-950/10 bg-white p-4 shadow-sm">
                <div>
                  <h3 className="font-semibold text-forest">{pickup.address.area} · {pickup.address.street}</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Household: {pickup.household?.fullName ?? "Household"} · Ordered {pickupDate(pickup.requestedDate)}
                  </p>
                  {latestUpdate && (
                    <p className="mt-1 text-xs text-slate-500">
                      Latest update: {municipalStatusLabel(pickup.status)} · {new Date(latestUpdate.createdAt).toLocaleString()}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-mint px-3 py-1 text-sm font-semibold text-forest">{municipalStatusLabel(pickup.status)}</span>
                  {pickup.completionPhotoPath && (
                    <a className="text-sm font-semibold text-leaf underline" href={`/api/pickups/${encodeURIComponent(pickup.id)}/completion-photo`} target="_blank" rel="noreferrer">Photo proof</a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}
