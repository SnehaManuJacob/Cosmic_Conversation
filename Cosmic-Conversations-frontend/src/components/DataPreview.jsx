import { useEffect, useState } from "react";

export default function DataPreview({ moduleName }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch(`/api/${moduleName}/table`)
      .then(r => r.json())
      .then(setInfo)
      .catch(e => setErr(e.message));
  }, [moduleName]);

  if (err) return <div className="text-red-400 text-sm">{err}</div>;
  if (!info) return <div className="text-sm text-neutral-400">Loading data preview…</div>;
  if (!info.ok) return <div className="text-red-400 text-sm">{info.error}</div>;

  return (
    <div className="bg-neutral-900 p-4 rounded-2xl">
      <div className="text-sm text-neutral-300 mb-2">
        <div><b>File:</b> {info.path}</div>
        <div><b>Rows:</b> {info.rows}</div>
        <div><b>Columns:</b> {info.cols.join(", ")}</div>
      </div>
      <div className="overflow-x-auto text-xs">
        <pre>{JSON.stringify(info.preview, null, 2)}</pre>
      </div>
    </div>
  );
}