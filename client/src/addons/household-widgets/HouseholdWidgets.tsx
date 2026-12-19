import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Pickup } from "../../types";
import { ADDON_FLAGS } from "../flags";

const CO2_KG_PER_RECYCLED_KG = 0.5;
const CO2_KG_PER_TREE_YEAR = 21.77;

const tips = [
  "Rinse food containers and let them dry before putting them in recycling.",
  "Keep paper clean and dry; greasy or wet paper can contaminate a recycling batch.",
  "Flatten cardboard boxes to save room in collection vehicles.",
  "Keep batteries and electronic waste separate from household recycling.",
  "Check lids and local guidance before recycling glass containers."
];

function verifiedDate(pickup: Pickup) {
  const verified = [...pickup.history].reverse().find((entry) => entry.status === "VERIFIED");
  return verified?.createdAt ?? pickup.requestedDate;
}

function weekStart(value: string) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
}

function currentWeekStreak(pickups: Pickup[]) {
  const activeWeeks = new Set(
    pickups
      .filter((pickup) => pickup.status === "VERIFIED")
      .map((pickup) => weekStart(verifiedDate(pickup)))
  );
  const thisWeek = weekStart(new Date().toISOString());
  let anchor = activeWeeks.has(thisWeek) ? thisWeek : thisWeek - 7 * 24 * 60 * 60 * 1000;
  let streak = 0;
  while (activeWeeks.has(anchor)) {
    streak += 1;
    anchor -= 7 * 24 * 60 * 60 * 1000;
  }
  return streak;
}

function ProgressRing({ value, target, label, unit }: { value: number; target: number; label: string; unit: string }) {
  const radius = 37;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(value / target, 1);
  const shown = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
  return (
    <div className="flex items-center gap-3">
      <svg className="h-24 w-24 shrink-0 -rotate-90" viewBox="0 0 100 100" role="img" aria-label={`${shown} ${unit} ${label}`}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#d1fae5" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#2f7b50"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${circumference * progress} ${circumference}`}
        />
        <text x="50" y="54" textAnchor="middle" dominantBaseline="middle" className="rotate-90 fill-forest text-[13px] font-bold">
          {shown}
        </text>
      </svg>
      <div>
        <p className="font-semibold text-forest">{label}</p>
        <p className="text-sm text-slate-600">{unit}</p>
        <p className="mt-1 text-xs text-slate-500">Goal: {target} {unit}</p>
      </div>
    </div>
  );
}

function ImpactCard({ pickups }: { pickups: Pickup[] }) {
  const verified = pickups.filter((pickup) => pickup.status === "VERIFIED");
  const kilograms = verified.reduce(
    (total, pickup) => total + pickup.items.reduce((weight, item) => weight + (item.verifiedWeightKg ?? 0), 0),
    0
  );
  const co2Saved = kilograms * CO2_KG_PER_RECYCLED_KG;
  const trees = co2Saved / CO2_KG_PER_TREE_YEAR;
  const streak = currentWeekStreak(pickups);
  const badges = [
    { name: "First Pickup", unlocked: verified.length > 0, detail: "Complete your first verified pickup" },
    { name: "10 kg Club", unlocked: kilograms >= 10, detail: "Recycle 10 kg or more" },
    { name: "4-Week Streak", unlocked: streak >= 4, detail: "Recycle in four consecutive weeks" }
  ];

  return (
    <section className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="impact-heading">
      <h2 id="impact-heading" className="text-lg font-bold text-forest">Your recycling impact</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <ProgressRing value={kilograms} target={100} label="Recycled" unit="kg" />
        <ProgressRing value={co2Saved} target={50} label="CO₂e saved" unit="kg estimated" />
        <ProgressRing value={trees} target={1} label="Tree equivalent" unit="tree-years" />
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">
        Environmental equivalents are illustrative estimates: 0.5 kg CO₂e per kg recycled and 21.77 kg CO₂e per tree-year.
      </p>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="font-semibold text-forest">Badges</h3>
        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {badges.map((badge) => (
            <li
              key={badge.name}
              className={`rounded-xl border p-3 ${badge.unlocked ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50 text-slate-500"}`}
            >
              <p className="font-semibold">{badge.unlocked ? "✓ " : "🔒 "}{badge.name}</p>
              <p className="mt-1 text-xs">{badge.unlocked ? "Unlocked" : badge.detail}</p>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500" aria-live="polite">Current weekly streak: {streak} {streak === 1 ? "week" : "weeks"}</p>
      </div>
    </section>
  );
}

function MonthlyChart({ pickups }: { pickups: Pickup[] }) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_unused, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { key, month: date.toLocaleDateString(undefined, { month: "short" }), kilograms: 0 };
  });
  const totals = new Map(months.map((month) => [month.key, 0]));
  pickups.filter((pickup) => pickup.status === "VERIFIED").forEach((pickup) => {
    const date = new Date(verifiedDate(pickup));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (totals.has(key)) {
      totals.set(key, (totals.get(key) ?? 0) + pickup.items.reduce((sum, item) => sum + (item.verifiedWeightKg ?? 0), 0));
    }
  });
  const data = months.map((month) => ({ ...month, kilograms: Number((totals.get(month.key) ?? 0).toFixed(2)) }));

  return (
    <section className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="monthly-heading">
      <h2 id="monthly-heading" className="font-bold text-forest">Monthly recycling</h2>
      <p className="mt-1 text-sm text-slate-600">Verified kilograms over the last six months</p>
      <div className="mt-4 h-64 w-full" role="img" aria-label="Monthly verified recycling weight bar chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -20 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="month" />
            <YAxis />
            <Tooltip formatter={(value) => [`${Number(value).toFixed(1)} kg`, "Recycled"]} />
            <Bar dataKey="kilograms" name="Recycled" fill="#2f7b50" radius={[5, 5, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function TipCarousel() {
  const [activeTip, setActiveTip] = useState(0);
  const move = (offset: number) => setActiveTip((current) => (current + offset + tips.length) % tips.length);
  return (
    <section className="rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="tip-heading">
      <p className="text-sm font-semibold text-leaf">Everyday recycling</p>
      <h2 id="tip-heading" className="mt-1 font-bold text-forest">Tip of the day</h2>
      <p className="mt-4 min-h-12 leading-6 text-slate-600" aria-live="polite">{tips[activeTip]}</p>
      <div className="mt-4 flex items-center justify-between">
        <button className="button-secondary px-3 py-2 text-sm" onClick={() => move(-1)} aria-label="Previous recycling tip">Previous</button>
        <span className="text-xs text-slate-500">{activeTip + 1} of {tips.length}</span>
        <button className="button-secondary px-3 py-2 text-sm" onClick={() => move(1)} aria-label="Next recycling tip">Next</button>
      </div>
    </section>
  );
}

export function HouseholdWidgets({ pickups }: { pickups: Pickup[] }) {
  if (!ADDON_FLAGS.householdWidgets) return null;
  return (
    <div className="mt-8 space-y-4">
      <ImpactCard pickups={pickups} />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <MonthlyChart pickups={pickups} />
        <TipCarousel />
      </div>
    </div>
  );
}
