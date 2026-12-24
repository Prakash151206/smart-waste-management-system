import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "./api";
import { GoogleIndiaMap } from "./addons/google-india-map/GoogleIndiaMap";
import { ADDON_FLAGS } from "./addons/flags";
import { HouseholdWidgets } from "./addons/household-widgets/HouseholdWidgets";
import { PickupFeedback } from "./addons/notifications-feedback/PickupFeedback";
import { GeminiPhotoClassifier } from "./addons/gemini-classifier/GeminiPhotoClassifier";
import { LocationPinControls, LocationPinMarker } from "./addons/location-pin/LocationPin";
import type { MunicipalOffice, Pickup, PickupStatus, Reward, User, WasteCategory } from "./types";

const roleLabels: Record<User["role"], string> = {
  USER: "User",
  MUNICIPAL: "Municipal officer",
  ADMIN: "Administrator"
};
const statusLabels: Record<PickupStatus, string> = {
  REQUESTED: "Requested",
  ASSIGNED: "Assigned",
  ON_THE_WAY: "On the way",
  COLLECTED: "Collected",
  COMPLETED: "Completed",
  VERIFIED: "Verified",
  CANCELLED: "Cancelled"
};

function formatPickupDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
}

function PageTitle({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-sm font-semibold text-leaf">{eyebrow}</p>}
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-forest">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-slate-600">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6 ${className}`}>{children}</section>;
}

function DataState({ loading, error, empty, retry }: { loading: boolean; error?: Error | null; empty?: boolean; retry?: () => void }) {
  if (loading) return <p className="py-8 text-center text-slate-600" role="status">Loading…</p>;
  if (error) return (
    <div className="rounded-xl bg-red-50 p-4 text-sm text-red-900" role="alert">
      <span>{error.message || "We couldn’t load this information."}</span>{" "}
      {retry && <button className="font-semibold underline" onClick={retry}>Try again</button>}
    </div>
  );
  if (empty) return <p className="py-8 text-center text-slate-600">Nothing to show yet.</p>;
  return null;
}

function StatusBadge({ status }: { status: PickupStatus }) {
  const styles: Record<PickupStatus, string> = {
    REQUESTED: "bg-amber-100 text-amber-900",
    ASSIGNED: "bg-blue-100 text-blue-900",
    ON_THE_WAY: "bg-indigo-100 text-indigo-900",
    COLLECTED: "bg-teal-100 text-teal-900",
    COMPLETED: "bg-emerald-100 text-emerald-900",
    VERIFIED: "bg-emerald-100 text-emerald-900",
    CANCELLED: "bg-slate-200 text-slate-700"
  };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status]}`}>{statusLabels[status]}</span>;
}

function PickupCard({ pickup }: { pickup: Pickup }) {
  return (
    <Link to={`/pickup/${pickup.id}`} className="block rounded-xl border border-emerald-950/10 p-4 transition hover:border-leaf/50 hover:bg-emerald-50/40 focus-visible:outline-2 focus-visible:outline-leaf">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-forest">{formatPickupDate(pickup.requestedDate)} · {pickup.timeSlot}</p>
        <StatusBadge status={pickup.status} />
      </div>
      <p className="mt-2 text-sm text-slate-600">{pickup.address.street}, {pickup.address.area}, {pickup.address.city}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {pickup.items.map((item) => <span className="rounded-full bg-mint px-2.5 py-1 text-xs text-forest" key={item.id}>{item.wasteCategory.name}</span>)}
      </div>
    </Link>
  );
}

export function HomePage({ user }: { user: User }) {
  const pickups = useQuery({ queryKey: ["pickups"], queryFn: api.pickups });
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.profile, enabled: user.role === "USER" });
  const mine = pickups.data?.pickups ?? [];
  return (
    <main className="page-shell py-10 sm:py-14">
      <div className="relative overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#174c35_0%,#246343_58%,#65a876_100%)] p-7 text-white shadow-xl shadow-emerald-950/10 sm:p-10">
        <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full border-[48px] border-white/10" aria-hidden="true" />
        <div className="relative">
          <p className="text-sm font-semibold text-emerald-200">{roleLabels[user.role]} account</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Welcome, {user.fullName}</h1>
          <p className="mt-3 max-w-xl text-emerald-50/90">Your local recycling activity, all in one place.</p>
          {user.role === "USER" && (
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 font-semibold text-forest shadow-sm" to="/pickup/new">Schedule a pickup</Link>
              <Link className="inline-flex items-center rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 font-semibold" to="/guide">Identify waste</Link>
              <span className="inline-flex items-center rounded-xl border border-white/15 px-4 py-2 text-sm">Points: <strong className="ml-1">{(profile.data?.user.pointsBalance ?? user.pointsBalance ?? 0).toFixed(2)}</strong></span>
            </div>
          )}
          {user.role === "ADMIN" && (
            <Link className="mt-6 inline-flex rounded-xl bg-white px-4 py-2.5 font-semibold text-forest shadow-sm" to="/municipality/requests">
              Review public waste orders
            </Link>
          )}
        </div>
      </div>
      {user.role === "USER" && profile.isError && <p className="mt-4 text-sm text-red-800" role="alert">Couldn’t load your current points balance. <button className="font-semibold underline" onClick={() => void profile.refetch()}>Retry</button></p>}
      {user.role === "USER" && <HouseholdWidgets pickups={mine} />}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-forest">{user.role === "USER" ? "Your pickups" : "Recent activity"}</h2>
        {user.role === "USER" && <Link className="button-primary px-4 py-2.5" to="/pickup/new">Schedule pickup</Link>}
      </div>
      <div className="mt-4 space-y-3">
        <DataState loading={pickups.isPending} error={pickups.error} empty={!pickups.isPending && !pickups.error && mine.length === 0} retry={() => void pickups.refetch()} />
        {mine.slice(0, 6).map((pickup) => <PickupCard key={pickup.id} pickup={pickup} />)}
      </div>
      {user.role === "USER" && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link to="/guide" className="rounded-2xl border border-emerald-950/10 bg-white p-5 hover:border-leaf/50"><h3 className="font-bold text-forest">Guide</h3><p className="mt-1 text-sm text-slate-600">Find how to prepare everyday items.</p></Link>
          <Link to="/rewards" className="rounded-2xl border border-emerald-950/10 bg-white p-5 hover:border-leaf/50"><h3 className="font-bold text-forest">Rewards</h3><p className="mt-1 text-sm text-slate-600">View your balance and redeem points.</p></Link>
        </div>
      )}
    </main>
  );
}

function MapClick({ onPick }: { onPick: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: (event) => onPick(Number(event.latlng.lat.toFixed(6)), Number(event.latlng.lng.toFixed(6))) });
  return null;
}

function MapView({ point }: { point: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.setView(point, 13);
  }, [map, point]);
  return null;
}

function LocationMap({ point, onPick }: { point: [number, number] | null; onPick: (lat: number, lng: number) => void }) {
  if (ADDON_FLAGS.googleIndiaMap && import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()) return <GoogleIndiaMap point={point} onPick={onPick} />;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-300">
      <MapContainer center={point ?? [22.9734, 78.6569]} zoom={point ? 13 : 5} scrollWheelZoom className="h-72 w-full">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapView point={point} />
        <MapClick onPick={onPick} />
        {point && (ADDON_FLAGS.locationPin ? <LocationPinMarker point={point} /> : <CircleMarker center={point} radius={9} pathOptions={{ color: "#174c35", fillColor: "#2f7b50", fillOpacity: 0.9 }} />)}
      </MapContainer>
      {ADDON_FLAGS.googleIndiaMap && !import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() && <p className="bg-amber-50 px-3 py-2 text-sm text-amber-900">Google Maps key isn’t configured. Showing the India-centered OpenStreetMap picker for now.</p>}
    </div>
  );
}

export function NewPickupPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.categories });
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.profile });
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [area, setArea] = useState("");
  const [addressId, setAddressId] = useState("new");
  const [slot, setSlot] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [point, setPoint] = useState<[number, number] | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const availability = useQuery({
    queryKey: ["availability", date, area],
    queryFn: () => api.availability(date, area),
    enabled: date.length > 0 && area.trim().length >= 2
  });
  const savedAddress = profile.data?.user.addresses.find((address) => address.id === addressId);
  const create = useMutation({
    mutationFn: async (form: FormData) => {
      const photo = form.get("photo");
      const result = await api.createPickup({
        requestedDate: date,
        timeSlot: slot,
        estimatedWeightKg: Number(form.get("estimatedWeightKg")),
        notes: String(form.get("notes") || ""),
        categoryIds: selected,
        addressId: addressId === "new" ? undefined : addressId,
        address: addressId === "new" ? {
          label: String(form.get("label")),
          street: String(form.get("street")),
          area,
          city: String(form.get("city")),
          postalCode: String(form.get("postalCode"))
        } : undefined,
        location: { latitude: point![0], longitude: point![1] }
      });
      if (photo instanceof File && photo.size > 0) {
        try {
          await api.uploadPickupPhoto(result.pickup.id, photo);
        } catch (error) {
          return { pickup: result.pickup, photoWarning: error instanceof Error ? error.message : "The photo could not be uploaded." };
        }
      }
      return { pickup: result.pickup, photoWarning: "" };
    },
    onSuccess: async ({ pickup, photoWarning }) => {
      await queryClient.invalidateQueries({ queryKey: ["pickups"] });
      if (photoWarning) setNotice(`Pickup created, but the photo was not attached: ${photoWarning}`);
      else navigate(`/pickup/${pickup.id}`);
    },
    onError: (error: Error) => setErrorMessage(error.message)
  });
  const today = new Date().toISOString().slice(0, 10);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    if (!selected.length) {
      setErrorMessage("Choose at least one waste category.");
      return;
    }
    if (!slot) {
      setErrorMessage("Choose an available pickup time.");
      return;
    }
    if (!point) {
      setErrorMessage("Select the pickup location on the map.");
      return;
    }
    create.mutate(new FormData(event.currentTarget));
  }

  return (
    <main className="page-shell py-10">
      <PageTitle eyebrow="Household" title="Schedule a pickup" description="Choose a collection date, service area, materials, and an exact map location." />
      <form className="grid gap-5 lg:grid-cols-[1fr_0.85fr]" onSubmit={submit}>
        <div className="space-y-5">
          <Panel>
            <h2 className="mb-4 text-lg font-bold text-forest">Pickup details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field-label">Date<input className="field-input" type="date" name="date" min={today} value={date} onChange={(event) => { setDate(event.target.value); setSlot(""); }} required /></label>
              <label className="field-label">Estimated total weight (kg)<input className="field-input" type="number" name="estimatedWeightKg" min="0.1" max="500" step="0.1" required /></label>
            </div>
            <div className="mt-4">
              <p className="mb-2 text-sm font-semibold text-forest">Available time slots</p>
              {area.trim().length < 2 ? <p className="text-sm text-slate-500">Enter your area to check availability.</p> : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <DataState loading={availability.isPending} error={availability.error} retry={() => void availability.refetch()} />
                  {availability.data?.slots.map(({ timeSlot, available }) => (
                    <label key={timeSlot} className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${available ? "cursor-pointer border-emerald-950/15" : "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400"}`}>
                      <input type="radio" name="timeSlot" value={timeSlot} checked={slot === timeSlot} disabled={!available} onChange={() => setSlot(timeSlot)} />
                      {timeSlot}{!available && " · full"}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </Panel>
          <Panel>
            <h2 className="mb-4 text-lg font-bold text-forest">Pickup address</h2>
            <label className="field-label">Choose saved address
              <select className="field-input" value={addressId} onChange={(event) => {
                const nextId = event.target.value;
                setAddressId(nextId);
                const selectedAddress = profile.data?.user.addresses.find((address) => address.id === nextId);
                setArea(selectedAddress?.area ?? "");
                setPoint(selectedAddress?.latitude !== null && selectedAddress?.latitude !== undefined && selectedAddress.longitude !== null ? [selectedAddress.latitude, selectedAddress.longitude] : null);
              }}>
                <option value="new">Enter a new address</option>
                {profile.data?.user.addresses.map((address) => <option key={address.id} value={address.id}>{address.label} · {address.street}, {address.area}</option>)}
              </select>
            </label>
            {addressId === "new" ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="field-label sm:col-span-2">Street address<input className="field-input" type="text" name="street" autoComplete="street-address" maxLength={160} required /></label>
                <label className="field-label">City<input className="field-input" type="text" name="city" autoComplete="address-level2" maxLength={100} required /></label>
                <label className="field-label">Postal code<input className="field-input" type="text" name="postalCode" autoComplete="postal-code" maxLength={20} required /></label>
                <label className="field-label">Address label<input className="field-input" type="text" name="label" placeholder="Home, Apartment…" maxLength={60} required /></label>
                <label className="field-label">Service area<input className="field-input" type="text" name="area" value={area} onChange={(event) => { setArea(event.target.value); setSlot(""); }} maxLength={100} required /></label>
              </div>
            ) : (
              <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                {savedAddress ? `${savedAddress.street}, ${savedAddress.area}, ${savedAddress.city} ${savedAddress.postalCode}` : "Loading saved address…"}
                <label className="field-label mt-3">Service area<input className="field-input bg-slate-100" value={area} readOnly /></label>
              </div>
            )}
            <p className="mb-2 mt-5 text-sm font-semibold text-forest">Tap the map to pin your collection location</p>
            <LocationMap point={point} onPick={(latitude, longitude) => setPoint([latitude, longitude])} />
            <LocationPinControls point={point} area={area} onPick={(latitude, longitude) => setPoint([latitude, longitude])} />
          </Panel>
        </div>
        <div className="space-y-5">
          <Panel>
            <h2 className="mb-4 text-lg font-bold text-forest">Waste categories</h2>
            <DataState loading={categories.isPending} error={categories.error} retry={() => void categories.refetch()} empty={!!categories.data && categories.data.categories.length === 0} />
            <div className="space-y-2">
              {categories.data?.categories.map((category) => (
                <label key={category.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-emerald-950/10 p-3 hover:bg-mint/50">
                  <input type="checkbox" checked={selected.includes(category.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, category.id] : current.filter((id) => id !== category.id))} />
                  <span className="font-medium text-forest">{category.name}</span>
                  <span className="ml-auto text-xs text-slate-500">{category.pointRate} pts/kg</span>
                </label>
              ))}
            </div>
          </Panel>
          <Panel>
            <h2 className="mb-4 text-lg font-bold text-forest">Notes and photo</h2>
            <label className="field-label">Instructions for the collector<textarea className="field-input min-h-24" name="notes" maxLength={1000} placeholder="Gate, access instructions, or sorting notes" /></label>
            <label className="field-label mt-4">Optional photo<input className="field-input" type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label>
            <p className="mt-1 text-xs text-slate-500">JPG, PNG, or WebP; maximum 5 MB.</p>
          </Panel>
          {errorMessage && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert">{errorMessage}</p>}
          {notice && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="status">{notice}</p>}
          <button type="submit" className="button-primary w-full py-3" disabled={create.isPending || categories.isPending}>{create.isPending ? "Scheduling…" : "Confirm pickup request"}</button>
        </div>
      </form>
    </main>
  );
}

export function PickupDetailsPage({ user }: { user: User }) {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const pickup = useQuery({ queryKey: ["pickup", id], queryFn: () => api.pickup(id), enabled: !!id });
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const item = pickup.data?.pickup;
  const rescheduleAvailability = useQuery({
    queryKey: ["reschedule-availability", id, date, item?.address.area],
    queryFn: () => api.availability(date, item!.address.area),
    enabled: Boolean(date && item?.address.area)
  });
  const availableRescheduleSlots = rescheduleAvailability.data?.slots.filter(({ timeSlot, available }) =>
    available || (date === item?.requestedDate.slice(0, 10) && timeSlot === item.timeSlot)
  ) ?? [];
  const reschedule = useMutation({
    mutationFn: () => api.reschedule(id, date, slot),
    onSuccess: async () => { setMessage("Pickup rescheduled."); setError(""); await queryClient.invalidateQueries({ queryKey: ["pickup", id] }); await queryClient.invalidateQueries({ queryKey: ["pickups"] }); },
    onError: (reason: Error) => { setError(reason.message); setMessage(""); }
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelPickup(id),
    onSuccess: async () => { setMessage("Pickup cancelled."); setError(""); await queryClient.invalidateQueries({ queryKey: ["pickup", id] }); await queryClient.invalidateQueries({ queryKey: ["pickups"] }); },
    onError: (reason: Error) => { setError(reason.message); setMessage(""); }
  });

  return (
    <main className="page-shell py-10">
      <PageTitle title="Pickup details" action={<Link className="button-secondary px-4 py-2" to="/">Back to dashboard</Link>} />
      <DataState loading={pickup.isPending} error={pickup.error} retry={() => void pickup.refetch()} />
      {item && (
        <>
          <Panel>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-sm text-slate-500">Pickup reference</p><p className="font-mono text-sm">{item.id}</p></div>
              <StatusBadge status={item.status} />
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><p className="text-sm text-slate-500">Scheduled</p><p className="font-semibold">{formatPickupDate(item.requestedDate)} · {item.timeSlot}</p></div>
              <div><p className="text-sm text-slate-500">Estimated weight</p><p className="font-semibold">{item.estimatedWeightKg} kg</p></div>
              <div className="sm:col-span-2"><p className="text-sm text-slate-500">Address</p><p className="font-semibold">{item.address.street}, {item.address.area}, {item.address.city} {item.address.postalCode}</p></div>
              <div className="sm:col-span-2"><p className="text-sm text-slate-500">Materials</p><div className="mt-1 flex flex-wrap gap-2">{item.items.map((waste) => <span className="rounded-full bg-mint px-3 py-1 text-sm text-forest" key={waste.id}>{waste.wasteCategory.name}{waste.verifiedWeightKg !== null ? ` · ${waste.verifiedWeightKg} kg` : ""}</span>)}</div></div>
              {item.notes && <div className="sm:col-span-2"><p className="text-sm text-slate-500">Notes</p><p>{item.notes}</p></div>}
              {item.photoPath && <div className="sm:col-span-2"><a className="font-semibold text-leaf underline" href={`/api/pickups/${encodeURIComponent(item.id)}/photo`} target="_blank" rel="noreferrer">View pickup photo</a></div>}
            </div>
          </Panel>
          <Panel className="mt-5">
            <h2 className="mb-5 text-lg font-bold text-forest">Status timeline</h2>
            <ol className="space-y-5">
              {item.history.map((entry) => (
                <li key={entry.id} className="relative flex gap-3">
                  <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full bg-leaf" aria-hidden="true" />
                  <div><p className="font-semibold">{statusLabels[entry.status]}</p><p className="text-sm text-slate-600">{new Date(entry.createdAt).toLocaleString()}{entry.actor ? ` · ${entry.actor.fullName}` : ""}</p>{entry.note && <p className="mt-1 text-sm text-slate-600">{entry.note}</p>}</div>
                </li>
              ))}
            </ol>
          </Panel>
          <PickupFeedback pickupId={id} enabled={user.role === "USER" && item.status === "VERIFIED"} />
          {user.role === "USER" && ["REQUESTED", "ASSIGNED"].includes(item.status) && (
            <Panel className="mt-5">
              <h2 className="mb-4 text-lg font-bold text-forest">Change this pickup</h2>
              <div className="flex flex-wrap gap-3">
                <input className="field-input max-w-48" type="date" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(event) => { setDate(event.target.value); setSlot(""); }} aria-label="New pickup date" />
                <select className="field-input max-w-48" value={slot} onChange={(event) => setSlot(event.target.value)} aria-label="New time slot">
                  <option value="">Choose an available time</option>
                  {availableRescheduleSlots.map(({ timeSlot }) => <option key={timeSlot} value={timeSlot}>{timeSlot}</option>)}
                </select>
                <button className="button-secondary px-4 py-2" disabled={!date || !slot || reschedule.isPending || rescheduleAvailability.isPending} onClick={() => reschedule.mutate()}>Reschedule</button>
                <button className="rounded-xl border border-red-200 px-4 py-2 font-semibold text-red-800 hover:bg-red-50" disabled={cancel.isPending} onClick={() => { if (window.confirm("Cancel this pickup request?")) cancel.mutate(); }}>Cancel pickup</button>
              </div>
              {(error || reschedule.error || cancel.error) && <p className="mt-3 text-sm text-red-800" role="alert">{error || reschedule.error?.message || cancel.error?.message}</p>}
              {message && <p className="mt-3 text-sm text-emerald-800" role="status">{message}</p>}
            </Panel>
          )}
        </>
      )}
    </main>
  );
}

export function WasteGuidePage() {
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.categories });
  const guide = useQuery({ queryKey: ["guide", query, categoryId], queryFn: () => api.guide(query, categoryId) });
  return (
    <main className="page-shell py-10">
      <PageTitle eyebrow="Learn" title="Guide" description="Search common household items to see their category and how to prepare them. Classification is based on the local guide." />
      <Panel>
        <div className="grid gap-3 sm:grid-cols-[1fr_15rem]">
          <label className="field-label">Search items<input className="field-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try “milk packet”" /></label>
          <label className="field-label">Category<select className="field-input" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">All categories</option>{categories.data?.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        </div>
      </Panel>
      <GeminiPhotoClassifier />
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <DataState loading={guide.isPending || categories.isPending} error={guide.error || categories.error} empty={!!guide.data && guide.data.items.length === 0} retry={() => { void guide.refetch(); void categories.refetch(); }} />
        {guide.data?.items.map((item) => (
          <Panel key={item.id}>
            <div className="flex items-start justify-between gap-3"><h2 className="font-bold text-forest">{item.name}</h2><span className="rounded-full bg-mint px-2.5 py-1 text-xs font-medium text-forest">{item.category.name}</span></div>
            <p className={`mt-3 text-sm font-semibold ${item.recyclable ? "text-emerald-800" : "text-amber-800"}`}>{item.recyclable ? "Accepted for recycling" : "Not currently recyclable"}</p>
            <p className="mt-1 text-sm leading-6 text-slate-600">{item.preparation}</p>
          </Panel>
        ))}
      </div>
    </main>
  );
}

export function RewardsPage() {
  const queryClient = useQueryClient();
  const rewards = useQuery({ queryKey: ["rewards"], queryFn: api.rewards });
  const ledger = useQuery({ queryKey: ["ledger"], queryFn: api.ledger });
  const redemptions = useQuery({ queryKey: ["redemptions"], queryFn: api.redemptions });
  const leaderboard = useQuery({ queryKey: ["leaderboard"], queryFn: api.leaderboard });
  const [message, setMessage] = useState("");
  const redeem = useMutation({
    mutationFn: api.redeem,
    onSuccess: async () => { setMessage("Reward redeemed successfully."); await queryClient.invalidateQueries({ queryKey: ["rewards"] }); await queryClient.invalidateQueries({ queryKey: ["ledger"] }); await queryClient.invalidateQueries({ queryKey: ["redemptions"] }); },
    onError: (error: Error) => setMessage(error.message)
  });
  return (
    <main className="page-shell py-10">
      <PageTitle eyebrow="Household" title="Points and rewards" description="Points are awarded only after a recycling center verifies your pickup." />
      <Panel className="bg-mint"><p className="text-sm font-semibold text-forest">Available balance</p><p className="mt-1 text-3xl font-bold text-forest">{(rewards.data?.pointsBalance ?? 0).toFixed(2)} <span className="text-base font-medium">points</span></p></Panel>
      {rewards.isError && <p className="mt-3 text-sm text-red-800" role="alert">{rewards.error.message} <button className="font-semibold underline" onClick={() => void rewards.refetch()}>Retry</button></p>}
      {message && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{message}</p>}
      <h2 className="mb-3 mt-8 text-xl font-bold text-forest">Reward catalog</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <DataState loading={rewards.isPending} error={rewards.error} empty={!!rewards.data && !rewards.data.rewards.length} retry={() => void rewards.refetch()} />
        {rewards.data?.rewards.map((reward) => (
          <Panel key={reward.id}>
            <h3 className="font-bold text-forest">{reward.name}</h3>
            <p className="mt-2 min-h-12 text-sm text-slate-600">{reward.description}</p>
            <p className="mt-3 font-semibold">{reward.pointsCost} points</p>
            <button className="button-primary mt-4 w-full py-2" disabled={redeem.isPending || rewards.data.pointsBalance < reward.pointsCost} onClick={() => redeem.mutate(reward.id)}>
              {rewards.data.pointsBalance < reward.pointsCost ? "Not enough points" : "Redeem"}
            </button>
          </Panel>
        ))}
      </div>
      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <Panel><h2 className="mb-4 font-bold text-forest">Points ledger</h2><DataState loading={ledger.isPending} error={ledger.error} empty={!!ledger.data && !ledger.data.transactions.length} retry={() => void ledger.refetch()} /><ul className="space-y-3">{ledger.data?.transactions.map((entry) => <li className="flex justify-between gap-3 border-b border-slate-100 pb-2 text-sm" key={entry.id}><span>{entry.description}<span className="block text-xs text-slate-500">{new Date(entry.createdAt).toLocaleDateString()}</span></span><strong className={entry.points >= 0 ? "text-emerald-800" : "text-red-700"}>{entry.points > 0 ? "+" : ""}{entry.points.toFixed(2)}</strong></li>)}</ul></Panel>
        <Panel><h2 className="mb-4 font-bold text-forest">Redemption history</h2><DataState loading={redemptions.isPending} error={redemptions.error} empty={!!redemptions.data && !redemptions.data.redemptions.length} retry={() => void redemptions.refetch()} /><ul className="space-y-3">{redemptions.data?.redemptions.map((entry) => <li className="flex justify-between gap-3 border-b border-slate-100 pb-2 text-sm" key={entry.id}><span>{entry.reward.name}<span className="block text-xs text-slate-500">{new Date(entry.createdAt).toLocaleDateString()}</span></span><span>{entry.points} pts · {entry.status.toLowerCase()}</span></li>)}</ul></Panel>
      </div>
      <Panel className="mt-5">
        <h2 className="mb-3 font-bold text-forest">Community leaderboard</h2>
        <p className="mb-4 text-sm text-slate-600">Only households that opt in from their profile appear here.</p>
        <DataState loading={leaderboard.isPending} error={leaderboard.error} empty={!!leaderboard.data && !leaderboard.data.participants.length} retry={() => void leaderboard.refetch()} />
        <ol className="space-y-2">{leaderboard.data?.participants.map((participant) => <li key={participant.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span><strong>#{participant.rank}</strong> · {participant.fullName}</span><strong>{participant.pointsBalance.toFixed(2)} pts</strong></li>)}</ol>
      </Panel>
    </main>
  );
}

export function CollectorTasksPage() {
  const queryClient = useQueryClient();
  const tasks = useQuery({ queryKey: ["pickups"], queryFn: api.pickups });
  const [completionPhotos, setCompletionPhotos] = useState<Record<string, File | null>>({});
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ON_THE_WAY" | "COLLECTED" }) => api.updatePickupStatus(id, status),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["pickups"] }); }
  });
  const complete = useMutation({
    mutationFn: ({ id, photo }: { id: string; photo: File }) => api.completePickup(id, photo),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pickups"] });
      setCompletionPhotos({});
    }
  });
  const pickups = tasks.data?.pickups ?? [];
  return (
    <main className="page-shell py-10">
      <PageTitle eyebrow="Collector" title="My collection tasks" description="Only pickups assigned to your collector account are shown." />
      <div className="space-y-4">
        <DataState loading={tasks.isPending} error={tasks.error} empty={!tasks.isPending && !tasks.error && !pickups.length} retry={() => void tasks.refetch()} />
        {pickups.map((pickup) => (
          <Panel key={pickup.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="font-bold text-forest">{pickup.address.street}, {pickup.address.area}</h2><p className="mt-1 text-sm text-slate-600">{pickup.address.city} · {formatPickupDate(pickup.requestedDate)} · {pickup.timeSlot}</p><p className="mt-1 text-sm text-slate-600">Household: {pickup.household?.fullName}</p></div>
              <StatusBadge status={pickup.status} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">{pickup.items.map((item) => <span key={item.id} className="rounded-full bg-mint px-3 py-1 text-sm">{item.wasteCategory.name}</span>)}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              {pickup.status === "ASSIGNED" && <button className="button-primary px-4 py-2" disabled={update.isPending} onClick={() => update.mutate({ id: pickup.id, status: "ON_THE_WAY" })}>Start route</button>}
              {pickup.status === "ON_THE_WAY" && <button className="button-primary px-4 py-2" disabled={update.isPending} onClick={() => update.mutate({ id: pickup.id, status: "COLLECTED" })}>Mark collected</button>}
              <Link className="button-secondary px-4 py-2" to={`/pickup/${pickup.id}`}>Details</Link>
            </div>
            {(pickup.status === "ON_THE_WAY" || pickup.status === "COLLECTED") && (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="font-semibold text-forest">Cleaning completion proof</p>
                <p className="mt-1 text-sm text-slate-600">Upload a clear photo after the waste area/item is cleaned, then mark this task complete for government admin review.</p>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <label className="field-label">Completion photo<input className="field-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCompletionPhotos((current) => ({ ...current, [pickup.id]: event.target.files?.[0] ?? null }))} /></label>
                  <button className="button-primary px-4 py-2" disabled={complete.isPending || !completionPhotos[pickup.id]} onClick={() => { const photo = completionPhotos[pickup.id]; if (photo) complete.mutate({ id: pickup.id, photo }); }}>
                    {complete.isPending ? "Submitting…" : "Mark task complete"}
                  </button>
                </div>
                {complete.error && <p className="mt-2 text-sm text-red-800" role="alert">{complete.error.message}</p>}
              </div>
            )}
            {pickup.status === "COMPLETED" && pickup.completionPhotoPath && (
              <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
                <strong>Task complete.</strong>{" "}
                <a className="underline" href={`/api/pickups/${encodeURIComponent(pickup.id)}/completion-photo`} target="_blank" rel="noreferrer">View submitted photo proof</a>
              </div>
            )}
          </Panel>
        ))}
        {update.error && <p className="text-sm text-red-800" role="alert">{update.error.message}</p>}
      </div>
    </main>
  );
}

export function CenterVerificationPage() {
  const queryClient = useQueryClient();
  const tasks = useQuery({ queryKey: ["center-pickups"], queryFn: api.centerPickups });
  const materials = useQuery({ queryKey: ["center-materials"], queryFn: api.centerMaterials });
  const [weightValues, setWeightValues] = useState<Record<string, Record<string, string>>>({});
  const [feedback, setFeedback] = useState("");
  const verify = useMutation({
    mutationFn: ({ pickup, items }: { pickup: Pickup; items: Array<{ id: string; verifiedWeightKg: number }> }) => api.verifyPickup(pickup.id, items),
    onSuccess: async (result) => { setFeedback(`Verified. ${result.pointsAwarded.toFixed(2)} points awarded.`); await queryClient.invalidateQueries({ queryKey: ["center-pickups"] }); },
    onError: (error: Error) => setFeedback(error.message)
  });
  const saveMaterials = useMutation({
    mutationFn: api.updateCenterMaterials,
    onSuccess: async () => { setFeedback("Accepted materials saved."); await queryClient.invalidateQueries({ queryKey: ["center-materials"] }); },
    onError: (error: Error) => setFeedback(error.message)
  });
  const selectedIds = materials.data?.center.acceptedMaterials.map((material) => material.wasteCategoryId) ?? [];
  return (
    <main className="page-shell py-10">
      <PageTitle eyebrow="Recycling center" title="Center verification" description={tasks.data?.center.name ?? "Verify collected materials and their measured weights."} />
      <Panel>
        <h2 className="mb-3 font-bold text-forest">Accepted materials</h2>
        <DataState loading={materials.isPending} error={materials.error} retry={() => void materials.refetch()} />
        <div className="flex flex-wrap gap-3">{materials.data?.categories.map((category) => <label key={category.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><input type="checkbox" checked={selectedIds.includes(category.id)} onChange={(event) => saveMaterials.mutate(event.target.checked ? [...selectedIds, category.id] : selectedIds.filter((id) => id !== category.id))} />{category.name}</label>)}</div>
      </Panel>
      {feedback && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{feedback}</p>}
      <h2 className="mb-3 mt-8 text-xl font-bold text-forest">Collected pickups awaiting verification</h2>
      <div className="space-y-4">
        <DataState loading={tasks.isPending} error={tasks.error} empty={!tasks.isPending && !tasks.error && !tasks.data?.pickups.some((pickup) => pickup.status === "COLLECTED")} retry={() => void tasks.refetch()} />
        {tasks.data?.pickups.filter((pickup) => pickup.status === "COLLECTED").map((pickup) => (
          <Panel key={pickup.id}>
            <div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-bold text-forest">{pickup.household?.fullName} · {pickup.address.area}</h3><p className="text-sm text-slate-600">{formatPickupDate(pickup.requestedDate)} · estimated {pickup.estimatedWeightKg} kg</p></div><StatusBadge status={pickup.status} /></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">{pickup.items.map((item) => (
              <label key={item.id} className="field-label">{item.wasteCategory.name} weight (kg)<input className="field-input" type="number" min="0" max="500" step="0.01" value={weightValues[pickup.id]?.[item.id] ?? (pickup.estimatedWeightKg / Math.max(1, pickup.items.length)).toFixed(2)} onChange={(event) => setWeightValues((current) => ({ ...current, [pickup.id]: { ...current[pickup.id], [item.id]: event.target.value } }))} /></label>
            ))}</div>
            <button className="button-primary mt-4 px-4 py-2" disabled={verify.isPending || pickup.items.some((item) => !selectedIds.includes(item.wasteCategoryId))} onClick={() => verify.mutate({ pickup, items: pickup.items.map((item) => ({ id: item.id, verifiedWeightKg: Number(weightValues[pickup.id]?.[item.id] ?? (pickup.estimatedWeightKg / Math.max(1, pickup.items.length)).toFixed(2)) })) })}>Verify weights and award points</button>
            {pickup.items.some((item) => !selectedIds.includes(item.wasteCategoryId)) && <p className="mt-2 text-xs text-amber-800">Accept each material before verifying this pickup.</p>}
          </Panel>
        ))}
      </div>
    </main>
  );
}

function ReportCards({ filters }: { filters: { from: string; to: string; area: string } }) {
  const report = useQuery({ queryKey: ["admin-report", filters], queryFn: () => api.report(filters) });
  return (
    <>
      <DataState loading={report.isPending} error={report.error} retry={() => void report.refetch()} />
      {report.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[["Total pickups", report.data.totalPickups], ["Verified kg", report.data.totalKg.toFixed(2)], ["Active households", report.data.activeHouseholds], ["Pending requests", report.data.pendingRequests]].map(([label, value]) => <Panel key={label as string}><p className="text-sm text-slate-600">{label}</p><p className="mt-2 text-3xl font-bold text-forest">{value}</p></Panel>)}
          </div>
          <Panel className="mt-4">
            <h2 className="mb-4 font-bold text-forest">Collected kilograms by category</h2>
            <div className="h-72 w-full" role="img" aria-label="Bar chart showing verified kilograms by waste category">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.data.collectedByCategory} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="category" />
                  <YAxis />
                  <Tooltip formatter={(value) => [`${Number(value).toFixed(2)} kg`, "Collected"]} />
                  <Bar dataKey="kilograms" fill="#2f7b50" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </>
      )}
    </>
  );
}

function AdminPickupAssignment({ pickup, collectors, centers }: { pickup: Pickup; collectors: Array<{ id: string; fullName: string }>; centers: Array<{ id: string; name: string }> }) {
  const queryClient = useQueryClient();
  const [collectorId, setCollectorId] = useState(pickup.assignedCollectorId ?? "");
  const [centerId, setCenterId] = useState(pickup.recyclingCenterId ?? "");
  const assign = useMutation({
    mutationFn: () => api.assignPickup(pickup.id, collectorId, centerId),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["pickups"] }); }
  });
  if (!["REQUESTED", "ASSIGNED"].includes(pickup.status)) return <span className="text-sm text-slate-500">Assignment closed</span>;
  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <select className="field-input" aria-label="Assign collector" value={collectorId} onChange={(event) => setCollectorId(event.target.value)}><option value="">Select collector</option>{collectors.map((collector) => <option key={collector.id} value={collector.id}>{collector.fullName}</option>)}</select>
      <select className="field-input" aria-label="Assign recycling center" value={centerId} onChange={(event) => setCenterId(event.target.value)}><option value="">Select center</option>{centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}</select>
      <button className="button-primary px-4 py-2" disabled={assign.isPending || !collectorId || !centerId} onClick={() => assign.mutate()}>{assign.isPending ? "Saving…" : "Assign"}</button>
      {assign.error && <p className="text-sm text-red-800" role="alert">{assign.error.message}</p>}
    </div>
  );
}

function AdminAccountForm() {
  const queryClient = useQueryClient();
  const [role, setRole] = useState<"MUNICIPAL" | "ADMIN">("MUNICIPAL");
  const [message, setMessage] = useState("");
  const offices = useQuery({ queryKey: ["municipal-offices"], queryFn: api.municipalOffices });
  const [officeId, setOfficeId] = useState("");
  const create = useMutation({
    mutationFn: (form: FormData) => api.createUser({
      fullName: String(form.get("fullName")),
      email: String(form.get("email")),
      password: String(form.get("password")),
      role,
      ...(role === "MUNICIPAL" && officeId ? { municipalOfficeId: officeId } : {})
    }),
    onSuccess: async () => {
      setMessage("Account created.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-collectors"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-centers"] })
      ]);
    },
    onError: (error: Error) => setMessage(error.message)
  });
  return (
    <Panel>
      <h2 className="mb-4 font-bold text-forest">Create staff account</h2>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); create.mutate(new FormData(event.currentTarget)); }}>
        <label className="field-label">Role<select className="field-input" value={role} onChange={(event) => setRole(event.target.value as typeof role)}><option value="MUNICIPAL">Municipal officer</option><option value="ADMIN">Administrator</option></select></label>
        {role === "MUNICIPAL" && <label className="field-label">Municipal office<select className="field-input" value={officeId} onChange={(event) => setOfficeId(event.target.value)} required><option value="">Select local office</option>{offices.data?.offices.filter((office) => office.isActive).map((office) => <option key={office.id} value={office.id}>{office.name}</option>)}</select></label>}
        <label className="field-label">Full name<input className="field-input" name="fullName" minLength={2} maxLength={100} required /></label>
        <label className="field-label">Email<input className="field-input" type="email" name="email" required /></label>
        <label className="field-label">Temporary password<input className="field-input" type="password" name="password" minLength={8} maxLength={72} required /></label>
        <button className="button-primary py-2.5" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create account"}</button>
      </form>
      {message && <p className="mt-3 text-sm text-slate-700" role="status">{message}</p>}
    </Panel>
  );
}

function AdminUserRow({ user, currentUserId }: { user: User; currentUserId: string }) {
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: (isActive: boolean) => api.setUserActive(user.id, isActive),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["admin-users"] }); }
  });
  return (
    <tr className="border-t border-slate-100">
      <td className="px-3 py-3"><span className="font-medium text-forest">{user.fullName}</span><span className="block text-xs text-slate-500">{user.email}</span></td>
      <td className="px-3 py-3 text-sm">{roleLabels[user.role]}</td>
      <td className="px-3 py-3 text-sm">{user.isActive === false ? "Inactive" : "Active"}</td>
      <td className="px-3 py-3 text-right"><button className="text-sm font-semibold text-leaf underline" disabled={update.isPending || user.id === currentUserId} onClick={() => update.mutate(user.isActive === false)}>{user.id === currentUserId ? "Current account" : user.isActive === false ? "Activate" : "Deactivate"}</button>{update.error && <p className="text-left text-xs text-red-800" role="alert">{update.error.message}</p>}</td>
    </tr>
  );
}

function RoleManagement({ users, currentUserId }: { users: User[]; currentUserId: string }) {
  const queryClient = useQueryClient();
  const offices = useQuery({ queryKey: ["municipal-offices"], queryFn: api.municipalOffices });
  const [editingId, setEditingId] = useState("");
  const [role, setRole] = useState<"USER" | "MUNICIPAL" | "ADMIN">("USER");
  const [officeId, setOfficeId] = useState("");
  const [message, setMessage] = useState("");
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const password = String(form.get("password") || "");
      return api.updateUser(editingId, {
        fullName: String(form.get("fullName")),
        email: String(form.get("email")),
        role,
        ...(role === "MUNICIPAL" && officeId ? { municipalOfficeId: officeId } : role !== "MUNICIPAL" ? { municipalOfficeId: null } : {}),
        ...(password ? { password } : {})
      });
    },
    onSuccess: async () => {
      setMessage("User details updated.");
      setEditingId("");
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-summary"] });
    },
    onError: (error: Error) => setMessage(error.message)
  });
  const remove = useMutation({
    mutationFn: api.deleteUser,
    onSuccess: async () => {
      setMessage("User deleted.");
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-summary"] });
    },
    onError: (error: Error) => setMessage(error.message)
  });
  const editing = users.find((account) => account.id === editingId);

  return (
    <Panel>
      <h2 className="mb-4 font-bold text-forest">Role management</h2>
      {editing ? (
        <form className="mb-5 grid gap-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); save.mutate(new FormData(event.currentTarget)); }}>
          <label className="field-label">Full name<input className="field-input" name="fullName" defaultValue={editing.fullName} minLength={2} maxLength={100} required /></label>
          <label className="field-label">Email<input className="field-input" name="email" type="email" defaultValue={editing.email} required /></label>
          <label className="field-label">Role<select className="field-input" value={role} onChange={(event) => setRole(event.target.value as typeof role)}><option value="USER">User</option><option value="MUNICIPAL">Municipal officer</option><option value="ADMIN">Administrator</option></select></label>
          {role === "MUNICIPAL" && <label className="field-label">Municipal office<select className="field-input" value={officeId} onChange={(event) => setOfficeId(event.target.value)} required><option value="">Select local office</option>{offices.data?.offices.filter((office) => office.isActive).map((office) => <option key={office.id} value={office.id}>{office.name}</option>)}</select></label>}
          <label className="field-label">New password <span className="font-normal">(optional)</span><input className="field-input" name="password" type="password" minLength={8} maxLength={72} /></label>
          <div className="flex gap-2 sm:col-span-2"><button className="button-primary px-4 py-2" disabled={save.isPending}>Save changes</button><button className="button-secondary px-4 py-2" type="button" onClick={() => setEditingId("")}>Cancel</button></div>
        </form>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[38rem] text-left">
          <thead><tr className="text-xs uppercase tracking-wide text-slate-500"><th className="px-3 pb-2">User details</th><th className="px-3 pb-2">Role</th><th className="px-3 pb-2">Status</th><th className="px-3 pb-2 text-right">Actions</th></tr></thead>
          <tbody>{users.map((account) => (
            <tr className="border-t border-slate-100" key={account.id}>
              <td className="px-3 py-3"><strong className="text-forest">{account.fullName}</strong><span className="block text-xs text-slate-500">{account.email}</span></td>
              <td className="px-3 py-3 text-sm">{roleLabels[account.role]}</td>
              <td className="px-3 py-3 text-sm">{account.isActive === false ? "Inactive" : "Active"}</td>
              <td className="px-3 py-3">
                <div className="flex justify-end gap-3">
                  <button className="text-sm font-semibold text-leaf underline" type="button" onClick={() => { setEditingId(account.id); setRole(account.role); setOfficeId(account.municipalOfficeId ?? ""); setMessage(""); }}>Edit</button>
                  <button className="text-sm font-semibold text-red-700 underline" type="button" disabled={remove.isPending || account.id === currentUserId} onClick={() => { if (window.confirm(`Delete ${account.fullName}?`)) remove.mutate(account.id); }}>{account.id === currentUserId ? "Current account" : "Delete"}</button>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {message && <p className="mt-3 text-sm text-slate-700" role="status">{message}</p>}
    </Panel>
  );
}

function MunicipalOfficeManagement() {
  const queryClient = useQueryClient();
  const offices = useQuery({ queryKey: ["municipal-offices"], queryFn: api.municipalOffices });
  const [editing, setEditing] = useState<MunicipalOffice | null>(null);
  const [message, setMessage] = useState("");
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const input = {
        name: String(form.get("name")),
        department: String(form.get("department")),
        address: String(form.get("address")),
        phone: String(form.get("phone")),
        email: String(form.get("email")),
        isActive: String(form.get("isActive")) === "true"
      };
      return editing ? api.updateMunicipalOffice(editing.id, input) : api.createMunicipalOffice(input);
    },
    onSuccess: async () => {
      setMessage(editing ? "Municipal office updated." : "Municipal office added.");
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ["municipal-offices"] });
    },
    onError: (error: Error) => setMessage(error.message)
  });
  const remove = useMutation({
    mutationFn: api.deleteMunicipalOffice,
    onSuccess: async () => {
      setMessage("Municipal office deleted.");
      await queryClient.invalidateQueries({ queryKey: ["municipal-offices"] });
    },
    onError: (error: Error) => setMessage(error.message)
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
      <Panel>
        <h2 className="mb-4 font-bold text-forest">{editing ? "Edit municipal office" : "Add municipal office"}</h2>
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(new FormData(event.currentTarget)); }}>
          <label className="field-label">Office name<input className="field-input" name="name" defaultValue={editing?.name ?? ""} minLength={2} maxLength={120} required /></label>
          <label className="field-label">Department<input className="field-input" name="department" defaultValue={editing?.department ?? "Waste & Sanitation Department"} minLength={2} maxLength={120} required /></label>
          <label className="field-label">Address<textarea className="field-input" name="address" defaultValue={editing?.address ?? ""} minLength={3} maxLength={300} required /></label>
          <label className="field-label">Phone<input className="field-input" name="phone" defaultValue={editing?.phone ?? ""} minLength={7} maxLength={30} required /></label>
          <label className="field-label">Official email<input className="field-input" name="email" type="email" defaultValue={editing?.email ?? ""} required /></label>
          <label className="field-label">Status<select className="field-input" name="isActive" defaultValue={editing?.isActive === false ? "false" : "true"}><option value="true">Active</option><option value="false">Inactive</option></select></label>
          <div className="flex gap-2"><button className="button-primary px-4 py-2" disabled={save.isPending}>{save.isPending ? "Saving…" : editing ? "Save office" : "Add office"}</button>{editing && <button className="button-secondary px-4 py-2" type="button" onClick={() => setEditing(null)}>Cancel</button>}</div>
        </form>
      </Panel>
      <Panel>
        <h2 className="mb-4 font-bold text-forest">Municipal office details</h2>
        <DataState loading={offices.isPending} error={offices.error} empty={!!offices.data && !offices.data.offices.length} retry={() => void offices.refetch()} />
        <div className="space-y-3">
          {offices.data?.offices.map((office) => (
            <article className="rounded-xl border border-emerald-950/10 p-4" key={office.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h3 className="font-bold text-forest">{office.name}</h3><p className="text-sm text-slate-600">{office.department}</p></div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${office.isActive ? "bg-emerald-100 text-emerald-900" : "bg-slate-200 text-slate-700"}`}>{office.isActive ? "Active" : "Inactive"}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{office.address}</p>
              <p className="mt-1 text-sm text-slate-600">{office.phone} · {office.email}</p>
              <p className="mt-2 text-xs text-slate-500">{office._count?.users ?? 0} linked municipal officers</p>
              <div className="mt-3 flex gap-3"><button className="text-sm font-semibold text-leaf underline" type="button" onClick={() => setEditing(office)}>Edit</button><button className="text-sm font-semibold text-red-700 underline" type="button" disabled={remove.isPending} onClick={() => { if (window.confirm(`Delete ${office.name}?`)) remove.mutate(office.id); }}>Delete</button></div>
            </article>
          ))}
        </div>
      </Panel>
      {message && <p className="text-sm text-slate-700 lg:col-span-2" role="status">{message}</p>}
    </div>
  );
}

function AdminRatesRewards() {
  const queryClient = useQueryClient();
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.categories });
  const rewards = useQuery({ queryKey: ["rewards"], queryFn: api.rewards });
  const [message, setMessage] = useState("");
  const rate = useMutation({
    mutationFn: ({ id, pointRate }: { id: string; pointRate: number }) => api.setPointRate(id, pointRate),
    onSuccess: async () => { setMessage("Point rate updated."); await queryClient.invalidateQueries({ queryKey: ["categories"] }); },
    onError: (error: Error) => setMessage(error.message)
  });
  const createReward = useMutation({
    mutationFn: (form: FormData) => api.createReward({ name: String(form.get("name")), description: String(form.get("description")), pointsCost: Number(form.get("pointsCost")) }),
    onSuccess: async () => { setMessage("Reward added."); await queryClient.invalidateQueries({ queryKey: ["rewards"] }); },
    onError: (error: Error) => setMessage(error.message)
  });
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel><h2 className="mb-4 font-bold text-forest">Points per kilogram</h2><DataState loading={categories.isPending} error={categories.error} retry={() => void categories.refetch()} /><div className="space-y-2">{categories.data?.categories.map((category) => <RateEditor key={category.id} category={category} onSave={(pointRate) => rate.mutate({ id: category.id, pointRate })} />)}</div></Panel>
      <Panel>
        <h2 className="mb-4 font-bold text-forest">Add a reward</h2>
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); createReward.mutate(new FormData(event.currentTarget)); event.currentTarget.reset(); }}>
          <label className="field-label">Reward name<input className="field-input" name="name" minLength={2} maxLength={100} required /></label>
          <label className="field-label">Description<textarea className="field-input" name="description" minLength={2} maxLength={500} required /></label>
          <label className="field-label">Points cost<input className="field-input" name="pointsCost" type="number" min="1" step="1" required /></label>
          <button className="button-primary w-full py-2.5" disabled={createReward.isPending}>Add reward</button>
        </form>
        <h3 className="mb-2 mt-5 font-semibold text-forest">Current catalog</h3>
        <DataState loading={rewards.isPending} error={rewards.error} empty={!!rewards.data && !rewards.data.rewards.length} retry={() => void rewards.refetch()} />
        <ul className="space-y-2">{rewards.data?.rewards.map((reward) => <li key={reward.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm"><span>{reward.name} · {reward.pointsCost} pts {reward.active ? "" : "(inactive)"}</span><button className="text-leaf underline" onClick={async () => { try { await api.updateReward(reward.id, { active: !reward.active }); await queryClient.invalidateQueries({ queryKey: ["rewards"] }); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update reward."); } }}>{reward.active ? "Deactivate" : "Activate"}</button></li>)}</ul>
      </Panel>
      {message && <p className="text-sm text-slate-700" role="status">{message}</p>}
    </div>
  );
}

function RateEditor({ category, onSave }: { category: WasteCategory; onSave: (rate: number) => void }) {
  const [value, setValue] = useState(String(category.pointRate));
  return <div className="flex items-center gap-3"><span className="min-w-24 text-sm">{category.name}</span><input aria-label={`${category.name} points per kg`} className="field-input max-w-28" type="number" min="0" max="1000" step="0.1" value={value} onChange={(event) => setValue(event.target.value)} /><button className="button-secondary px-3 py-2 text-sm" onClick={() => onSave(Number(value))}>Save</button></div>;
}

export function AdminDashboardPage({ user }: { user: User }) {
  const pickups = useQuery({ queryKey: ["pickups"], queryFn: api.pickups });
  const collectors = useQuery({ queryKey: ["admin-collectors"], queryFn: api.adminCollectors });
  const centers = useQuery({ queryKey: ["admin-centers"], queryFn: api.adminCenters });
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => api.adminUsers() });
  const summary = useQuery({ queryKey: ["admin-summary"], queryFn: api.adminSummary });
  const [from, setFrom] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [area, setArea] = useState("");
  const [managementTab, setManagementTab] = useState<"roles" | "offices" | "program">("roles");
  const filters = { from, to, area };
  return (
    <main className="page-shell py-10">
      <PageTitle eyebrow="Municipality" title="Admin dashboard" description="Monitor collection activity, assign teams, and manage the local recycling program." />
      <Panel>
        <div className="flex flex-wrap items-end gap-3">
          <label className="field-label">From<input className="field-input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="field-label">To<input className="field-input" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          <label className="field-label">Area<input className="field-input" value={area} maxLength={100} onChange={(event) => setArea(event.target.value)} placeholder="All areas" /></label>
          <button className="button-secondary px-4 py-2.5" onClick={() => { window.location.href = api.reportCsvUrl(filters); }}>Export CSV</button>
        </div>
      </Panel>
      <div className="mt-4"><ReportCards filters={filters} /></div>
      <h2 className="mb-3 mt-9 text-xl font-bold text-forest">Pickup assignments</h2>
      <div className="space-y-3">
        <DataState loading={pickups.isPending || collectors.isPending || centers.isPending} error={pickups.error || collectors.error || centers.error} empty={!pickups.isPending && !pickups.error && !pickups.data?.pickups.length} retry={() => { void pickups.refetch(); void collectors.refetch(); void centers.refetch(); }} />
        {pickups.data?.pickups.map((pickup) => (
          <Panel key={pickup.id}>
            <div className="flex flex-wrap justify-between gap-3">
              <div><h3 className="font-semibold text-forest">{pickup.address.area} · {pickup.household?.fullName}</h3><p className="text-sm text-slate-600">{formatPickupDate(pickup.requestedDate)} · {pickup.timeSlot}</p></div>
              <StatusBadge status={pickup.status} />
            </div>
            {pickup.completionPhotoPath && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                Municipal cleaning proof submitted.{" "}
                <a className="font-semibold underline" href={`/api/pickups/${encodeURIComponent(pickup.id)}/completion-photo`} target="_blank" rel="noreferrer">View photo proof</a>
              </div>
            )}
            <AdminPickupAssignment pickup={pickup} collectors={collectors.data?.collectors ?? []} centers={centers.data?.centers ?? []} />
          </Panel>
        ))}
      </div>
      <h2 className="mb-3 mt-9 text-xl font-bold text-forest">Program management</h2>
      <DataState loading={summary.isPending} error={summary.error} retry={() => void summary.refetch()} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3"><Panel><p className="text-sm text-slate-600">User accounts</p><p className="mt-1 text-2xl font-bold text-forest">{summary.data?.usersByRole.USER ?? 0}</p></Panel><Panel><p className="text-sm text-slate-600">Municipal officers</p><p className="mt-1 text-2xl font-bold text-forest">{summary.data?.usersByRole.MUNICIPAL ?? 0}</p></Panel><Panel><p className="text-sm text-slate-600">Administrators</p><p className="mt-1 text-2xl font-bold text-forest">{summary.data?.usersByRole.ADMIN ?? 0}</p></Panel></div>
      <div className="mb-5 flex flex-wrap gap-2 rounded-2xl border border-emerald-950/10 bg-white p-2">
        {([
          ["roles", "Role management"],
          ["offices", "Municipal office details"],
          ["program", "Accounts & rewards"]
        ] as const).map(([tab, label]) => (
          <button key={tab} type="button" className={`rounded-xl px-4 py-2 text-sm font-semibold ${managementTab === tab ? "bg-mint text-forest" : "text-slate-600 hover:bg-slate-50"}`} onClick={() => setManagementTab(tab)}>{label}</button>
        ))}
      </div>
      {managementTab === "roles" && (
        <DataState loading={users.isPending} error={users.error} empty={!!users.data && !users.data.users.length} retry={() => void users.refetch()} />
      )}
      {managementTab === "roles" && users.data && <RoleManagement users={users.data.users} currentUserId={user.id} />}
      {managementTab === "offices" && <MunicipalOfficeManagement />}
      {managementTab === "program" && <div className="space-y-5"><AdminAccountForm /><AdminRatesRewards /></div>}
    </main>
  );
}

export function ProfilePage() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.profile });
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: api.notifications });
  const [message, setMessage] = useState("");
  const update = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: async (result) => {
      setMessage("Profile updated.");
      queryClient.setQueryData(["session"], { user: result.user });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard"] })
      ]);
    },
    onError: (error: Error) => setMessage(error.message)
  });
  const markRead = useMutation({
    mutationFn: api.markNotificationRead,
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["notifications"] }); }
  });
  const user = profile.data?.user;
  return (
    <main className="page-shell py-10">
      <PageTitle title="Profile" description="Manage your account details and see collection updates." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <h2 className="mb-4 font-bold text-forest">Account details</h2>
          <DataState loading={profile.isPending} error={profile.error} retry={() => void profile.refetch()} />
          {user && (
            <>
              <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); update.mutate({ fullName: String(new FormData(event.currentTarget).get("fullName")) }); }}>
                <label className="field-label">Full name<input className="field-input" name="fullName" minLength={2} maxLength={100} defaultValue={user.fullName} required /></label>
                <label className="field-label">Email<input className="field-input bg-slate-50" value={user.email} readOnly /></label>
                <p className="text-sm text-slate-600">Role: {roleLabels[user.role]}</p>
                <button className="button-primary px-4 py-2" disabled={update.isPending}>Save profile</button>
              </form>
              {user.role === "USER" && (
                <label className="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                  <input className="mt-0.5" type="checkbox" checked={user.leaderboardOptIn ?? false} disabled={update.isPending} onChange={(event) => update.mutate({ leaderboardOptIn: event.target.checked })} />
                  <span><strong>Opt in to the community leaderboard</strong><span className="mt-1 block">Your name and points balance will be visible to signed-in households. You can opt out at any time.</span></span>
                </label>
              )}
              {message && <p className="mt-3 text-sm text-slate-700" role="status">{message}</p>}
              <h3 className="mb-2 mt-6 font-semibold text-forest">Saved addresses</h3>
              {!user.addresses.length ? <p className="text-sm text-slate-600">Your pickup addresses will appear here after you schedule a collection.</p> : <ul className="space-y-2">{user.addresses.map((address) => <li className="rounded-lg bg-slate-50 p-3 text-sm" key={address.id}><strong>{address.label}</strong> · {address.street}, {address.area}, {address.city}</li>)}</ul>}
            </>
          )}
        </Panel>
        <Panel>
          <h2 className="mb-4 font-bold text-forest">Notifications</h2>
          <DataState loading={notifications.isPending} error={notifications.error} empty={!!notifications.data && !notifications.data.notifications.length} retry={() => void notifications.refetch()} />
          <ul className="space-y-3">{notifications.data?.notifications.map((notification) => <li key={notification.id} className={`rounded-xl border p-3 ${notification.readAt ? "border-slate-100" : "border-emerald-200 bg-emerald-50/50"}`}><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-forest">{notification.title}</h3><p className="mt-1 text-sm text-slate-600">{notification.message}</p><p className="mt-1 text-xs text-slate-500">{new Date(notification.createdAt).toLocaleString()}</p></div>{!notification.readAt && <button className="shrink-0 text-xs font-semibold text-leaf underline" onClick={() => markRead.mutate(notification.id)}>Mark read</button>}</div></li>)}</ul>
        </Panel>
      </div>
    </main>
  );
}

export function NotFoundPage() {
  return <main className="page-shell py-20 text-center"><p className="font-semibold text-leaf">404 · Page not found</p><h1 className="mt-3 text-3xl font-bold text-forest">This page isn’t in the collection.</h1><Link className="button-primary mt-6 px-5 py-3" to="/">Back to home</Link></main>;
}
