export default function StatusPill({ label, tone = "neutral" }) {
  const colors = {
    neutral: "bg-neutral-800 text-neutral-200 border-neutral-700",
    success: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    warning: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    danger:  "bg-rose-500/15 text-rose-300 border-rose-500/30",
  };
  return (
    <span className={`px-3 py-1 rounded-full text-xs border ${colors[tone] || colors.neutral}`}>
      {label}
    </span>
  );
}
