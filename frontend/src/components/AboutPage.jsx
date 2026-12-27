import { CheckCircle2, Cpu, Database, ShieldCheck, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

export default function AboutPage() {
  const [health, setHealth] = useState("checking");

  useEffect(() => {
    let active = true;
    apiRequest("/api/health")
      .then((d) => {
        if (active) setHealth(d?.status === "ok" ? "ok" : "degraded");
      })
      .catch(() => {
        if (active) setHealth("offline");
      });
    return () => {
      active = false;
    };
  }, []);

  const features = [
    {
      title: "Real-Time WebSocket Streaming",
      desc: "Every delivery streams in strict sequence order with automatic reconnect replay (`?since=:seq`).",
      Icon: Zap,
    },
    {
      title: "Grounded AI Insights",
      desc: "Commentary, 3-highlight innings summaries, and Ask the Match rely strictly on stored PostgreSQL data.",
      Icon: Cpu,
    },
    {
      title: "PostgreSQL Persistence",
      desc: "Users, matches, deliveries, predictions, and moderated fan chat are persisted transactionally.",
      Icon: Database,
    },
    {
      title: "Role-Based Security",
      desc: "bcrypt password hashing, PyJWT auth, fan rate limits (5 msgs / 10s), and server-enforced admin controls.",
      Icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="broadcast-card relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="grid items-center gap-6 md:grid-cols-3">
          <div className="md:col-span-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#FCD34D]">
              India AI Open Round 2
            </span>
            <h1 className="mt-3 text-3xl font-extrabold text-white">
              About Krikbuzz <span className="text-[#F59E0B]">Live</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#B8C2D1]">
              Krikbuzz Live is a real-time cricket match centre engineered with React, Tailwind CSS,
              FastAPI, PostgreSQL, WebSockets, and Google Gemini AI. Match{" "}
              <code className="rounded bg-[#101827] px-1.5 py-0.5 text-[#F59E0B]">demo</code> is a
              clearly labeled, continuously looping 5-over simulation built for live evaluation.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  health === "ok"
                    ? "border border-pitch-500/40 bg-pitch-500/15 text-pitch-400"
                    : health === "checking"
                    ? "border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]"
                    : "border border-live-500/40 bg-live-500/15 text-live-400"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                API Status: {health === "ok" ? "Operational" : health === "checking" ? "Checking..." : "Unavailable"}
              </span>
              <span className="text-xs font-semibold italic text-[#F59E0B]">
                Cricket. Live. Always.
              </span>
            </div>
          </div>

          <div className="flex justify-center">
            <img
              src="/images/trophy-glow.jpg"
              alt="Golden cricket trophy"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
              className="h-44 w-44 rounded-2xl object-contain mix-blend-lighten"
            />
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {features.map(({ title, desc, Icon }) => (
          <article key={title} className="broadcast-card rounded-2xl p-5">
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-[#F59E0B]/15 text-[#F59E0B]">
              <Icon className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-white">{title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B8C2D1]">{desc}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
