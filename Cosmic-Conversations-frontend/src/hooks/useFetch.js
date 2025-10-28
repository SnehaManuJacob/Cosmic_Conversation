import { useEffect, useState } from "react";

export default function useFetch(url, { map = (x) => x, deps = [] } = {}) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setErr("");
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => !cancel && setData(map(j)))
      .catch((e) => !cancel && setErr(e.message))
      .finally(() => !cancel && setLoading(false));
    return () => { cancel = true; };
    // eslint-disable-next-line
  }, deps);

  return { data, err, loading };
}
