export function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm text-neutral-300">
      <input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)} />
      {label}
    </label>
  );
}
export function Select({ label, value, onChange, options }) {
  return (
    <label className="text-sm text-neutral-300 flex items-center gap-2">
      <span>{label}</span>
      <select className="bg-neutral-800 rounded px-2 py-1" value={value} onChange={e=>onChange(e.target.value)}>
        {options.map(o=> <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
export function Slider({ label, value, min, max, step, onChange }) {
  return (
    <label className="text-sm text-neutral-300 flex items-center gap-3">
      <span className="w-48">{label}</span>
      <input className="w-56" type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(Number(e.target.value))} />
      <span className="text-neutral-400 w-16">{value}</span>
    </label>
  );
}
