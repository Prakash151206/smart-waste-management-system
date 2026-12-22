import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { ADDON_FLAGS } from "../flags";
import { classifyWastePhoto } from "./api";

const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
const maximumSize = 5 * 1024 * 1024;

export function GeminiPhotoClassifier() {
  const session = useQuery({
    queryKey: ["session"],
    queryFn: api.currentUser,
    retry: false,
    enabled: ADDON_FLAGS.geminiPhotoClassifier
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [inputError, setInputError] = useState("");
  const classify = useMutation({ mutationFn: classifyWastePhoto });

  useEffect(() => {
    if (!photo) {
      setPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(photo);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo]);

  if (!ADDON_FLAGS.geminiPhotoClassifier) return null;

  function choosePhoto(file: File | null) {
    setInputError("");
    classify.reset();
    if (!file) {
      setPhoto(null);
      return;
    }
    if (!allowedTypes.includes(file.type)) {
      setPhoto(null);
      setInputError("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > maximumSize) {
      setPhoto(null);
      setInputError("The image must be no larger than 5 MB.");
      return;
    }
    setPhoto(file);
  }

  const user = session.data?.user;
  return (
    <section className="mt-5 rounded-2xl border border-emerald-950/10 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="gemini-classifier-title">
      <p className="text-sm font-semibold text-leaf">Gemini photo identification</p>
      <h2 id="gemini-classifier-title" className="mt-1 text-xl font-bold text-forest">Not sure what it is?</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Upload a clear photo for an AI category suggestion, then verify it against your local waste guide.</p>
      <p className="mt-1 text-xs leading-5 text-slate-500">The image is sent to Google Gemini for analysis and is not stored by RecycleConnect. Avoid photos containing people or sensitive information.</p>

      {session.isPending && <p className="mt-4 text-sm text-slate-600" role="status">Checking your account…</p>}
      {session.isError && <p className="mt-4 text-sm text-red-800" role="alert">Couldn’t check your account. Refresh the page and try again.</p>}
      {!session.isPending && !session.isError && user?.role !== "USER" && (
        <p className="mt-4 text-sm text-slate-600">
          Sign in with a household account to use photo identification.{" "}
          <Link className="font-semibold text-leaf underline" to="/login">Sign in</Link>
        </p>
      )}
      {!session.isPending && !session.isError && user?.role === "USER" && (
        <div
          className="mt-4 rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            choosePhoto(event.dataTransfer.files?.[0] ?? null);
          }}
        >
          <p className="mb-3 text-sm font-semibold text-forest">Drop a clear waste photo here</p>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="field-label">
            Choose a waste photo
            <input
              className="field-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(event) => choosePhoto(event.currentTarget.files?.[0] ?? null)}
            />
          </label>
          <button
            className="button-primary px-4 py-3"
            type="button"
            disabled={!photo || classify.isPending}
            onClick={() => { if (photo) classify.mutate(photo); }}
          >
            {classify.isPending ? "Analyzing photo…" : "Identify waste"}
          </button>
          </div>
        </div>
      )}

      {inputError && <p className="mt-3 text-sm text-red-800" role="alert">{inputError}</p>}
      {classify.isError && <p className="mt-3 text-sm text-red-800" role="alert">{classify.error.message}</p>}
      {previewUrl && <img className="mt-4 max-h-56 rounded-xl border border-slate-200 object-contain" src={previewUrl} alt="Selected waste item preview" />}
      {classify.data && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4" role="status" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-bold text-forest">{classify.data.classification.itemName}</h3>
            {classify.data.classification.category && (
              <span className="rounded-full bg-mint px-3 py-1 text-sm font-semibold text-forest">
                {classify.data.classification.category.name}
              </span>
            )}
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-700">{classify.data.classification.explanation}</p>
          {classify.data.classification.guideItem ? (
            <div className="mt-3 border-t border-emerald-200 pt-3">
              <p className={`text-sm font-semibold ${classify.data.classification.guideItem.recyclable ? "text-emerald-800" : "text-amber-800"}`}>
                {classify.data.classification.guideItem.recyclable ? "Listed as recyclable" : "Not currently recyclable"}
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-600">{classify.data.classification.guideItem.preparation}</p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              {classify.data.classification.category
                ? "No exact local guide entry was found for this item. Check with your collection program before sorting it."
                : "Gemini could not choose a local waste category with confidence. Try a clearer photo or search the guide."}
            </p>
          )}
          <p className="mt-3 text-xs text-slate-500">AI suggestions can be wrong. Follow municipal guidance, especially for hazardous items.</p>
        </div>
      )}
    </section>
  );
}
