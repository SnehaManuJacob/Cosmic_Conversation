export default function PageIntro({ title, subtitle, bullets = [] }) {
  return (
    <div className="bg-neutral-900 rounded-2xl p-4 mb-4">
      <h2 className="text-xl font-semibold mb-1">{title}</h2>
      {subtitle && <p className="text-sm text-neutral-300 mb-2">{subtitle}</p>}
      {bullets.length > 0 && (
        <ul className="list-disc pl-5 space-y-1 text-sm text-neutral-300">
          {bullets.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
      )}
    </div>
  );
}