import { Offline } from "./offline";
import "@/components/shell/shell.css";
import "@/app/(trainee)/app/workout/[id]/workout.css";

export const metadata = { title: "אין חיבור", robots: { index: false } };

/** Kept on the device by public/workout-sw.js and shown at the address that could not be reached. The same for everyone. */
export default function OfflinePage() {
  return <div className="shell shell--trainee wk-offline"><main id="main" className="shell__main" tabIndex={-1}><Offline /></main></div>;
}
