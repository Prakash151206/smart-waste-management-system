import { Toaster } from "react-hot-toast";
import { ADDON_FLAGS } from "../flags";

export function AddonToaster() {
  if (!ADDON_FLAGS.notificationsAndFeedback) return null;
  return <Toaster position="top-right" toastOptions={{ duration: 4000 }} />;
}
