export function expectedBusinesses(input) {
  const groups = [];
  const normalize = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const identities = (row) => {
    const keys = [];
    for (const field of ["web", "instagram", "facebook", "tiktok"]) {
      if (!/^https?:/.test(row[field] || "")) continue;
      try {
        const url = new URL(row[field]);
        const query = [...url.searchParams.entries()].filter(([name]) => name.toLowerCase() === "id").sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => name + "=" + value).join("&");
        keys.push(field + ":" + url.hostname.toLowerCase().replace(/^www\./, "") + url.pathname.toLowerCase().replace(/\/+$/, "") + (query ? "?" + query : ""));
      } catch {}
    }
    for (const field of ["whatsapp", "telefono_fijo"]) {
      const digits = String(row[field] || "").replace(/\D/g, "");
      if (digits) keys.push(field + ":" + digits);
    }
    return [...new Set(keys)];
  };
  for (const row of input) {
    const nameKey = normalize(row.nombre);
    const keys = identities(row);
    const matches = keys.length ? groups.filter((group) => group.nameKey === nameKey && keys.some((key) => group.identities.has(key))) : [];
    if (!matches.length) {
      groups.push({ nameKey, identities: new Set(keys), rows: [row] });
      continue;
    }
    const target = matches[0];
    target.rows.push(row);
    keys.forEach((key) => target.identities.add(key));
    for (const extra of matches.slice(1)) {
      target.rows.push(...extra.rows);
      extra.identities.forEach((key) => target.identities.add(key));
      groups.splice(groups.indexOf(extra), 1);
    }
  }
  return groups.map(({ rows: locations }) => {
    locations.sort((a, b) => Number(a.id) - Number(b.id));
    const score = (row) => ["foto", "logo", "whatsapp", "telefono_fijo", "web", "instagram", "facebook"].reduce((total, field) => total + Number(!!row[field]), 0);
    return locations.slice().sort((a, b) => score(b) - score(a) || Number(a.id) - Number(b.id))[0].id;
  }).sort();
}
