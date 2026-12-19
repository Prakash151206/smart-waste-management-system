export interface GeminiClassification {
  itemName: string;
  category: { id: string; name: string } | null;
  explanation: string;
  guideItem: { name: string; recyclable: boolean; preparation: string } | null;
}

export async function classifyWastePhoto(photo: File) {
  const form = new FormData();
  form.append("photo", photo);
  const response = await fetch("/api/addons/gemini-classifier/classify", {
    method: "POST",
    credentials: "include",
    body: form
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(result?.error ?? `Photo classification failed (${response.status}).`);
  }
  return response.json() as Promise<{ classification: GeminiClassification }>;
}
