import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import toast from "react-hot-toast";
import { api } from "../../api";
import type { User } from "../../types";
import { ADDON_FLAGS } from "../flags";

export function NotificationBell({ user }: { user?: User }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: api.notifications,
    enabled: Boolean(user) && ADDON_FLAGS.notificationsAndFeedback,
    refetchInterval: 60_000
  });
  const unread = notifications.data?.notifications.filter((notification) => !notification.readAt) ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const markOne = useMutation({
    mutationFn: api.markNotificationRead,
    onSuccess: async () => {
      await refresh();
      toast.success("Notification marked as read.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const markAll = useMutation({
    mutationFn: async () => Promise.all(unread.map((notification) => api.markNotificationRead(notification.id))),
    onSuccess: async () => {
      await refresh();
      toast.success("All notifications marked as read.");
    },
    onError: (error: Error) => toast.error(error.message)
  });

  if (!user || !ADDON_FLAGS.notificationsAndFeedback) return null;

  return (
    <div className="relative">
      <button
        className="button-secondary relative px-3 py-2 text-sm"
        type="button"
        aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ""}`}
        aria-expanded={open}
        aria-controls="notification-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
        {unread.length > 0 && <span className="ml-1 rounded-full bg-forest px-1.5 py-0.5 text-xs text-white">{unread.length}</span>}
      </button>
      {open && (
        <section id="notification-menu" className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-emerald-950/10 bg-white p-4 shadow-xl" aria-label="Notifications">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-forest">Notifications</h2>
            {unread.length > 0 && (
              <button
                className="text-xs font-semibold text-leaf underline"
                type="button"
                disabled={markAll.isPending}
                onClick={() => markAll.mutate()}
              >
                {markAll.isPending ? "Marking…" : "Mark all as read"}
              </button>
            )}
          </div>
          {notifications.isPending && <p className="py-5 text-center text-sm text-slate-600" role="status">Loading notifications…</p>}
          {notifications.isError && (
            <div className="mt-3 text-sm text-red-800" role="alert">
              <p>{notifications.error.message}</p>
              <button className="mt-1 font-semibold underline" onClick={() => void notifications.refetch()}>Try again</button>
            </div>
          )}
          {notifications.data && notifications.data.notifications.length === 0 && <p className="py-5 text-center text-sm text-slate-600">You’re all caught up.</p>}
          <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto">
            {notifications.data?.notifications.slice(0, 8).map((notification) => (
              <li key={notification.id} className={`rounded-xl border p-3 ${notification.readAt ? "border-slate-100" : "border-emerald-200 bg-emerald-50/50"}`}>
                <p className="text-sm font-semibold text-forest">{notification.title}</p>
                <p className="mt-1 text-xs leading-5 text-slate-600">{notification.message}</p>
                {!notification.readAt && (
                  <button
                    className="mt-2 text-xs font-semibold text-leaf underline"
                    disabled={markOne.isPending}
                    onClick={() => markOne.mutate(notification.id)}
                  >
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
