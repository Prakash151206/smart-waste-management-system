import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { FormEvent, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./api";
import { ADDON_FLAGS } from "./addons/flags";
import { AddonToaster } from "./addons/notifications-feedback/AddonToaster";
import { NotificationBell } from "./addons/notifications-feedback/NotificationBell";
import { CollectorRoutePage, MunicipalRequestsPage } from "./addons/municipal-requests/MunicipalRequests";
import type { User } from "./types";
import {
  AdminDashboardPage,
  CenterVerificationPage,
  CollectorTasksPage,
  HomePage,
  NewPickupPage,
  NotFoundPage,
  PickupDetailsPage,
  ProfilePage,
  RewardsPage,
  WasteGuidePage
} from "./pages";

function App() {
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ["session"],
    queryFn: api.currentUser,
    retry: false
  });
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => queryClient.setQueryData(["session"], { user: null })
  });

  if (session.isPending) {
    return <main className="grid min-h-screen place-items-center text-forest">Loading your account…</main>;
  }

  const user = session.data?.user ?? undefined;
  return (
    <div className="min-h-screen bg-[#f7faf7] text-ink">
      <Header user={user} onLogout={() => logout.mutate()} logoutPending={logout.isPending} />
      <AddonToaster />
      {session.isError && (
        <div className="mx-auto mt-5 flex max-w-6xl items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          <span>We couldn’t check your account. Check your connection and try again.</span>
          <button className="font-semibold underline" onClick={() => session.refetch()}>Retry</button>
        </div>
      )}
      <Routes>
        <Route path="/" element={user ? <HomePage user={user} /> : <Landing />} />
        <Route
          path="/login"
          element={user ? <Navigate to="/" replace /> : <AuthPage mode="login" />}
        />
        <Route
          path="/register"
          element={user ? <Navigate to="/" replace /> : <AuthPage mode="register" />}
        />
        <Route path="/pickup/new" element={<RoleGate user={user} roles={["HOUSEHOLD"]}><NewPickupPage /></RoleGate>} />
        <Route path="/pickup/:id" element={user ? <PickupDetailsPage user={user} /> : <Navigate to="/login" replace />} />
        <Route path="/guide" element={<WasteGuidePage />} />
        <Route path="/rewards" element={<RoleGate user={user} roles={["HOUSEHOLD"]}><RewardsPage /></RoleGate>} />
        <Route path="/collector/tasks" element={<RoleGate user={user} roles={["COLLECTOR"]}><CollectorTasksPage /></RoleGate>} />
        <Route path="/municipality/requests" element={ADDON_FLAGS.municipalRequests ? <RoleGate user={user} roles={["ADMIN"]}><MunicipalRequestsPage /></RoleGate> : <Navigate to="/" replace />} />
        <Route path="/collector/routes" element={ADDON_FLAGS.municipalRequests ? <RoleGate user={user} roles={["COLLECTOR"]}><CollectorRoutePage /></RoleGate> : <Navigate to="/" replace />} />
        <Route path="/center/verification" element={<RoleGate user={user} roles={["CENTER"]}><CenterVerificationPage /></RoleGate>} />
        <Route path="/admin" element={<RoleGate user={user} roles={["ADMIN"]}><AdminDashboardPage user={user!} /></RoleGate>} />
        <Route path="/profile" element={user ? <ProfilePage /> : <Navigate to="/login" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <footer className="border-t border-emerald-950/10 px-6 py-6 text-center text-sm text-slate-600">
        RecycleConnect · Building cleaner neighborhoods together
      </footer>
    </div>
  );
}

function Header({
  user,
  onLogout,
  logoutPending
}: {
  user?: User;
  onLogout: () => void;
  logoutPending: boolean;
}) {
  return (
    <header className="border-b border-emerald-950/10 bg-white">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4" aria-label="Main navigation">
        <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
          <Link to="/" className="flex items-center gap-2 font-bold tracking-tight text-forest">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-mint text-lg" aria-hidden="true">↻</span>
            <span>RecycleConnect</span>
          </Link>
          {!user && <div className="flex items-center gap-3 text-sm font-semibold sm:hidden"><Link to="/login" className="text-forest">Sign in</Link><Link to="/register" className="button-primary px-3 py-2">Join</Link></div>}
          {user && <div className="flex items-center gap-2 sm:hidden"><button className="button-secondary px-3 py-2 text-sm" onClick={onLogout} disabled={logoutPending}>{logoutPending ? "Signing out…" : "Sign out"}</button></div>}
        </div>
        {user ? (
          <>
            <NotificationBell user={user} />
            <div className="flex w-full items-center gap-1 overflow-x-auto pb-1 text-sm font-medium sm:w-auto sm:pb-0">
              <NavItem to="/">Home</NavItem>
              {user.role === "HOUSEHOLD" && <><NavItem to="/pickup/new">Schedule</NavItem><NavItem to="/guide">Waste guide</NavItem><NavItem to="/rewards">Rewards</NavItem></>}
              {user.role === "COLLECTOR" && <NavItem to="/collector/tasks">My tasks</NavItem>}
              {user.role === "COLLECTOR" && ADDON_FLAGS.municipalRequests && <NavItem to="/collector/routes">Pickup routes</NavItem>}
              {user.role === "CENTER" && <NavItem to="/center/verification">Verification</NavItem>}
              {user.role === "ADMIN" && <><NavItem to="/admin">Admin</NavItem>{ADDON_FLAGS.municipalRequests && <NavItem to="/municipality/requests">Public requests</NavItem>}</>}
              <NavItem to="/profile">Profile</NavItem>
            </div>
            <div className="hidden items-center gap-3 sm:flex">
              <span className="text-sm text-slate-600">{user.fullName}</span>
              <button className="button-secondary px-3 py-2 text-sm" onClick={onLogout} disabled={logoutPending}>{logoutPending ? "Signing out…" : "Sign out"}</button>
            </div>
          </>
        ) : (
          <div className="hidden items-center gap-3 text-sm font-semibold sm:flex">
            <Link to="/guide" className="text-forest hover:text-leaf">Waste guide</Link>
            <Link to="/login" className="text-forest hover:text-leaf">Sign in</Link>
            <Link to="/register" className="button-primary px-4 py-2">Join</Link>
          </div>
        )}
      </nav>
    </header>
  );
}

function NavItem({ to, children }: { to: string; children: ReactNode }) {
  return <NavLink to={to} end={to === "/"} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 ${isActive ? "bg-mint font-semibold text-forest" : "text-slate-600 hover:bg-slate-50 hover:text-forest"}`}>{children}</NavLink>;
}

function RoleGate({ user, roles, children }: { user?: User; roles: User["role"][]; children: ReactNode }) {
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function Landing() {
  return (
    <main>
      <section className="mx-auto grid max-w-6xl gap-12 px-5 py-16 md:grid-cols-[1.1fr_0.9fr] md:items-center md:py-24">
        <div>
          <p className="mb-5 inline-flex rounded-full bg-mint px-3 py-1 text-sm font-semibold text-forest">
            A better way to recycle locally
          </p>
          <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight text-forest sm:text-5xl">
            Small actions. Cleaner communities.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">
            RecycleConnect brings households and local collection teams together to make responsible waste sorting simpler.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className="button-primary px-5 py-3">Create a household account</Link>
            <Link to="/login" className="button-secondary px-5 py-3">User login</Link>
            {ADDON_FLAGS.municipalRequests && <Link to="/login" className="button-secondary px-5 py-3">Admin login</Link>}
          </div>
        </div>
        <div className="relative overflow-hidden rounded-[2rem] bg-forest p-8 text-white shadow-xl shadow-emerald-950/10 sm:p-10">
          <div className="absolute -right-10 -top-12 h-48 w-48 rounded-full bg-emerald-400/20" aria-hidden="true" />
          <div className="relative">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-200">A circular future</p>
            <div className="mt-8 grid grid-cols-2 gap-3">
              {["Sort thoughtfully", "Connect locally", "Collect reliably", "Waste less"].map((item, index) => (
                <div key={item} className="rounded-2xl border border-white/15 bg-white/10 p-4">
                  <span className="text-2xl" aria-hidden="true">{["♻", "⌖", "✓", "✳"][index]}</span>
                  <p className="mt-3 text-sm font-semibold">{item}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:grid-cols-3">
          <Feature title="For households" text="Get started with a secure account and take part in your local recycling program." />
          <Feature title="For collection teams" text="One shared service for the people who make neighborhood recovery possible." />
          <Feature title="For communities" text="Support a more connected, accountable approach to waste collection." />
        </div>
      </section>
    </main>
  );
}

function Feature({ title, text }: { title: string; text: string }) {
  return (
    <article>
      <div className="mb-3 h-1 w-10 rounded-full bg-leaf" aria-hidden="true" />
      <h2 className="font-bold text-forest">{title}</h2>
      <p className="mt-2 leading-6 text-slate-600">{text}</p>
    </article>
  );
}

function AuthPage({ mode }: { mode: "login" | "register" }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState("");
  const isRegister = mode === "register";
  const mutation = useMutation({
    mutationFn: (form: FormData) => {
      const email = String(form.get("email"));
      const password = String(form.get("password"));
      return isRegister
        ? api.register(String(form.get("fullName")), email, password)
        : api.login(email, password);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["session"], data);
      navigate("/", { replace: true });
    },
    onError: (error: Error) => setErrorMessage(error.message)
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    mutation.mutate(new FormData(event.currentTarget));
  }

  return (
    <main className="mx-auto max-w-md px-5 py-14 sm:py-20">
      <div className="rounded-3xl border border-emerald-950/10 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold text-leaf">{isRegister ? "Join the community" : "Welcome back"}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-forest">
          {isRegister ? "Create your account" : "Sign in"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {isRegister ? "Household accounts can register here. Other roles are invited by an administrator." : "Use the email and password linked to your account."}
        </p>
        <form className="mt-7 space-y-4" onSubmit={submit}>
          {isRegister && (
            <label className="field-label">
              Full name
              <input className="field-input" type="text" name="fullName" autoComplete="name" minLength={2} maxLength={100} required />
            </label>
          )}
          <label className="field-label">
            Email address
            <input className="field-input" type="email" name="email" autoComplete="email" maxLength={254} required />
          </label>
          <label className="field-label">
            Password
            <input className="field-input" type="password" name="password" autoComplete={isRegister ? "new-password" : "current-password"} minLength={8} maxLength={72} required />
            {isRegister && <span className="mt-1 text-xs font-normal text-slate-500">Use at least 8 characters.</span>}
          </label>
          {errorMessage && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{errorMessage}</p>}
          <button className="button-primary w-full py-3" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
          </button>
          <p className="text-center text-sm text-slate-600">
            {isRegister ? "Already have an account?" : "New to RecycleConnect?"}{" "}
            <Link className="font-semibold text-leaf underline-offset-2 hover:underline" to={isRegister ? "/login" : "/register"}>
              {isRegister ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}

export default App;
