import { CheckCircle2, LogOut } from "lucide-react";

export default function LogoutModal({ mode, onCancel, onConfirm, onDismissSuccess }) {
  if (!mode) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#334561] bg-[#243247] p-6 text-center shadow-2xl">
        {mode === "confirm" ? (
          <>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-live-500/15 text-live-400">
              <LogOut className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-white">Sign out of Krikbuzz Live?</h2>
            <p className="mt-1.5 text-xs text-[#B8C2D1]">
              You can keep watching live scores, and sign back in anytime to submit predictions or
              chat.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-[#334561] bg-[#172033] py-2 text-xs font-semibold text-[#B8C2D1] transition hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="rounded-lg bg-live-500 py-2 text-xs font-bold text-white transition hover:bg-live-600"
              >
                Yes, Sign Out
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-pitch-500/20 text-pitch-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-white">Logged Out Successfully</h2>
            <p className="mt-1.5 text-xs text-[#B8C2D1]">
              Your session token has been cleared safely from this device.
            </p>
            <button
              type="button"
              onClick={onDismissSuccess}
              className="mt-5 w-full rounded-lg bg-[#F59E0B] py-2.5 text-xs font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24]"
            >
              OK
            </button>
          </>
        )}
      </div>
    </div>
  );
}
