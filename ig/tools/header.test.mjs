import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const read = (n) => readFileSync(new URL("../" + n, import.meta.url), "utf8");
test("La demo usa la identidad de Catálogo de negocios", () => {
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
  assert.match(h, /<title>Catálogo de negocios<\/title>/);
  assert.ok(!h.includes("Directorio de negocios"));
  assert.match(h, /favicon-oficial\.svg/);
  assert.match(h, /og-directorio\.png/);
  const og = createHash("sha256")
    .update(readFileSync(new URL("../assets/img/og-directorio.png", import.meta.url)))
    .digest("hex")
    .slice(0, 12);
  assert.equal(h.split(`og-directorio.png?v=${og}`).length - 1, 2);
  assert.ok(!h.includes('class="brand-logo"'));
  assert.ok(!h.includes("installBanner"));
});
test("Instalación desde instagram", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.start_url, "./");
  assert.equal(m.name, "Catálogo de negocios");
  assert.equal(m.short_name, "Catálogo");
  for (const i of m.icons) assert.ok(read(i.src).length);
});
test("Página de error vuelve a inicio", () =>
  assert.match(read("404.html"), /href="\/ig\/"/));
