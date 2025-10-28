export default function ResultCard({ title="Result", data }) {
  if (!data) return null;
  return (
    <div className="bg-neutral-900 p-4 rounded-2xl">
      <h3 className="font-medium mb-2">{title}</h3>
      <pre className="text-sm overflow-x-auto">{JSON.stringify(data, null, 2)}</pre>
    </div>
  );
}