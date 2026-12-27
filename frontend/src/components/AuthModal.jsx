import { Activity, Eye, EyeOff, Lock, Mail, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

export default function AuthModal({ isOpen, initialMode = "login", onClose, onAuthenticated }) {
  const [mode, setMode] = useState(initialMode); // login | signup
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError("");
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const path = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const payload =
        mode === "signup" ? { name: name.trim(), email, password } : { email, password };
      const data = await apiRequest(path, { method: "POST", body: payload });
      onAuthenticated(data.token, data.user);
      setName("");
      setEmail("");
      setPassword("");
      onClose();
    } catch (err) {
      setError(err.message || "Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="grid w-full max-w-2xl overflow-hidden rounded-2xl border border-[#334561] bg-[#243247] shadow-2xl md:grid-cols-5">
        {/* Brand Panel (#101827) */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#101827] p-6 md:col-span-2 md:flex">
          <img
            src="/images/hero-stadium.jpg"
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
          />
          <div className="relative z-10 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F59E0B] text-[#101827]">
              <Activity className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <p className="text-lg font-extrabold leading-none text-white">Krikbuzz</p>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#F59E0B]">
                Live
              </p>
            </div>
          </div>

          <div className="relative z-10 space-y-2">
            <h3 className="text-xl font-bold leading-snug text-white">
              {mode === "signup" ? "Join the Cricket Community" : "Welcome Back!"}
            </h3>
            <p className="text-xs leading-relaxed text-[#B8C2D1]">
              {mode === "signup"
                ? "Create your fan account to predict overs, climb the live leaderboard, and join AI-moderated fan chat."
                : "Sign in to pick upcoming overs, track your prediction points, and access your live dashboard."}
            </p>
          </div>

          <p className="relative z-10 text-[10px] font-medium uppercase tracking-widest text-[#F59E0B]">
            Cricket. Live. Always.
          </p>
        </div>

        {/* Form Panel (#243247) */}
        <div className="p-6 md:col-span-3">
          <div className="flex items-center justify-between pb-4">
            <div>
              <h2 id="auth-modal-title" className="text-xl font-bold text-white">
                {mode === "signup" ? "Create Account" : "Sign In"}
              </h2>
              <p className="mt-0.5 text-xs text-[#B8C2D1]">
                {mode === "signup"
                  ? "New accounts automatically receive the fan role."
                  : "Enter your credentials to continue."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="rounded-lg p-1.5 text-[#B8C2D1] transition hover:bg-[#172033] hover:text-white focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-4 grid grid-cols-2 rounded-lg border border-[#334561] bg-[#101827] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-md py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-[#F59E0B] text-[#101827]"
                  : "text-[#B8C2D1] hover:text-white"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError("");
              }}
              className={`rounded-md py-2 text-xs font-semibold transition ${
                mode === "signup"
                  ? "bg-[#F59E0B] text-[#101827]"
                  : "text-[#B8C2D1] hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-live-500/40 bg-live-500/10 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "signup" && (
              <div>
                <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-[#B8C2D1]">
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8ea0ba]" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-lg border border-[#334561] bg-[#172033] py-2.5 pl-9 pr-3 text-sm text-white placeholder-[#7f90aa] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-[#B8C2D1]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8ea0ba]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="fan@example.com"
                  className="w-full rounded-lg border border-[#334561] bg-[#172033] py-2.5 pl-9 pr-3 text-sm text-white placeholder-[#7f90aa] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1 block text-xs font-medium text-[#B8C2D1]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8ea0ba]" />
                <input
                  id="auth-password"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={mode === "signup" ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "signup" ? "At least 6 characters" : "Enter password"}
                  className="w-full rounded-lg border border-[#334561] bg-[#172033] py-2.5 pl-9 pr-10 text-sm text-white placeholder-[#7f90aa] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8ea0ba] hover:text-white"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full rounded-lg bg-[#F59E0B] py-2.5 text-sm font-bold text-[#101827] shadow-gold transition hover:bg-[#FBBF24] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/60 disabled:opacity-60"
            >
              {submitting
                ? "Please wait..."
                : mode === "signup"
                ? "Create Fan Account"
                : "Login"}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-[#B8C2D1]">
            {mode === "signup" ? (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                  }}
                  className="font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
                >
                  Login
                </button>
              </>
            ) : (
              <>
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError("");
                  }}
                  className="font-semibold text-[#F59E0B] hover:text-[#FBBF24]"
                >
                  Sign Up
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
