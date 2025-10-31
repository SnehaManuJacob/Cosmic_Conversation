export default function StatCard({ label, value, hint, tone = "neutral" }) {
  const toneMap = {
    neutral: "from-neutral-900 to-neutral-950 border-neutral-800",
    success: "from-emerald-900/20 to-neutral-950 border-emerald-600/30",
    warning: "from-amber-900/20 to-neutral-950 border-amber-600/30",
    danger:  "from-rose-900/20 to-neutral-950 border-rose-600/30",
  };
  return (
    <div className={`bg-gradient-to-br rounded-xl p-4 border ${toneMap[tone] || toneMap.neutral}`}>
      <p className="text-xs text-neutral-400">{label}</p>
      <p className="text-base mt-1">{value}</p>
      {hint && <p className="text-[10px] text-neutral-500 mt-1">{hint}</p>}
    </div>
  );
}
