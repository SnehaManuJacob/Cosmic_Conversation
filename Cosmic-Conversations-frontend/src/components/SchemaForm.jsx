import { useEffect, useState } from "react";

export default function SchemaForm({ moduleName, onSubmit, initial }) {
  const [schema, setSchema] = useState(null);
  const [values, setValues] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setError(""); setSchema(null);
    fetch(`/api/${moduleName}/schema`)
      .then(r => r.json())
      .then(s => {
        if (cancelled) return;
        setSchema(s);
        const defaults = Object.fromEntries(
          s.fields.map(f => [f.key, initial?.[f.key] ?? (f.default ?? "")])
        );
        setValues(defaults);
      })
      .catch(e => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [moduleName, initial]);

  const update = (k, type) => (e) => {
    const v = type === "number" ? Number(e.target.value) : e.target.value;
    setValues(prev => ({ ...prev, [k]: v }));
  };

  if (error) return <div className="text-red-400 text-sm">{error}</div>;
  if (!schema) return <div className="text-sm text-neutral-400">Loading form…</div>;

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(values, schema); }}
          className="grid md:grid-cols-3 gap-4 bg-neutral-900 p-4 rounded-2xl">
      {schema.fields.map((f) => (
        <label key={f.key} className="flex flex-col gap-1">
          <span className="text-sm text-neutral-300">{f.label}</span>
          <input
            type={f.type || "text"}
            min={f.min} max={f.max} step={f.step}
            value={values[f.key]}
            onChange={update(f.key, f.type)}
            className="bg-neutral-800 rounded px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
            title={f.help} placeholder={f.help}
            required={f.required ?? true}
          />
        </label>
      ))}
      <div className="md:col-span-3">
        <button className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600">Predict</button>
      </div>
    </form>
  );
}
