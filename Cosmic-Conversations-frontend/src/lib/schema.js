export async function fetchSchema(mod) {
  const res = await fetch(`/api/${mod}/schema`);
  if (!res.ok) throw new Error(`Failed to load schema for ${mod}`);
  return res.json();
}
