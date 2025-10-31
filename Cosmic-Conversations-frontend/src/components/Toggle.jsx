export default function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm select-none cursor-pointer">
      <span className="text-neutral-300">{label}</span>
      <span
        onClick={() => onChange(!checked)}
        className={`w-10 h-6 rounded-full relative transition
          ${checked ? "bg-emerald-500/30" : "bg-neutral-700"}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition
            ${checked ? "left-5" : "left-0.5"}`}
        />
      </span>
    </label>
  );
}