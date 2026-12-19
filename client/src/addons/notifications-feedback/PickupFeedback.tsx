import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import toast from "react-hot-toast";
import { ADDON_FLAGS } from "../flags";
import { feedbackApi } from "./feedbackApi";

export function PickupFeedback({ pickupId, enabled }: { pickupId: string; enabled: boolean }) {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const feedback = useQuery({
    queryKey: ["pickup-feedback", pickupId],
    queryFn: () => feedbackApi.get(pickupId),
    enabled: enabled && ADDON_FLAGS.notificationsAndFeedback
  });
  const submit = useMutation({
    mutationFn: () => feedbackApi.submit(pickupId, rating, comment.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pickup-feedback", pickupId] });
      toast.success("Thanks for sharing your feedback.");
    },
    onError: (error: Error) => toast.error(error.message)
  });

  if (!enabled || !ADDON_FLAGS.notificationsAndFeedback || feedback.isPending || feedback.isError || feedback.data?.feedback || dismissed) {
    return feedback.isError && enabled && ADDON_FLAGS.notificationsAndFeedback
      ? <p className="mt-4 text-sm text-red-800" role="alert">Couldn’t load the rating form. Refresh the page to try again.</p>
      : null;
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-slate-950/50 p-4" role="presentation">
      <section className="w-full max-w-lg rounded-3xl border border-emerald-950/10 bg-white p-6 shadow-2xl sm:p-8" role="dialog" aria-modal="true" aria-labelledby="pickup-feedback-title">
        <p className="text-sm font-semibold text-leaf">Pickup verified</p>
        <h2 id="pickup-feedback-title" className="mt-1 text-2xl font-bold text-forest">How was your collection?</h2>
        <p className="mt-2 text-sm text-slate-600">Your feedback helps improve the local recycling service.</p>
        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-semibold text-forest">Your rating</legend>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                className={`rounded-lg px-2 py-1 text-3xl focus-visible:outline-2 focus-visible:outline-leaf ${value <= rating ? "text-amber-500" : "text-slate-300"}`}
                type="button"
                aria-label={`${value} star${value === 1 ? "" : "s"}`}
                aria-pressed={rating === value}
                onClick={() => setRating(value)}
              >
                ★
              </button>
            ))}
          </div>
        </fieldset>
        <label className="field-label mt-4">
          Comment (optional)
          <textarea className="field-input min-h-24" maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} />
        </label>
        <p className="mt-1 text-right text-xs text-slate-500">{comment.length}/1000</p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button className="button-secondary px-4 py-2" type="button" onClick={() => setDismissed(true)}>Maybe later</button>
          <button className="button-primary px-4 py-2" type="button" disabled={rating < 1 || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending ? "Sending…" : "Submit rating"}
          </button>
        </div>
      </section>
    </div>
  );
}
