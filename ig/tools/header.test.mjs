import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (n) => readFileSync(new URL("../" + n, import.meta.url), "utf8");
test("La demo usa la identidad de Directorio de negocios", () => {
  const h = read("index.html");
  for (const k of [
    "og:title",
    "og:image",
    "twitter:card",
    "apple-touch-icon",
    "canonical",
    "description",
    "manifest",
  ])
    assert.ok(h.includes(k));
  assert.ok(!h.includes("datos.js"));
  assert.ok(!h.includes("Cyber Plaza"));
  assert.match(h, /favicon-oficial\.svg/);
  assert.match(h, /og-directorio\.png/);
});
test("Instalación desde instagram", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.start_url, "./");
  assert.equal(m.name, "Directorio de negocios");
  for (const i of m.icons) assert.ok(read(i.src).length);
});
test("Página de error vuelve a inicio", () =>
  assert.match(read("404.html"), /href="\/ig\/"/));
