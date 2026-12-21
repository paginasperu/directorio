import { expectedBusinesses } from "./expected-businesses.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCsv } from "../assets/js/csv.js";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
const read = (n) => readFileSync(new URL(n, root), "utf8");
const origin = "https://" + read("CNAME").trim();
const live = process.argv.includes("--live");
const rows = parseCsv(read("data/negocios.csv"));
const visibleBusinessIds = expectedBusinesses(rows);
const promos = parseCsv(read("data/promociones.csv")).filter(
  (p) =>
    p.ejemplo !== "1" &&
    (!p.vigencia_hasta ||
      p.vigencia_hasta >=
        new Date().toLocaleDateString("sv-SE", { timeZone: "America/Lima" })),
);
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "chrome" } : {}),
  ignoreDefaultArgs: ["--hide-scrollbars"],
});
async function run(width) {
  const p = await browser.newPage({
    viewport: { width, height: 800 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5000);
  let retry = 0;
  if (!live)
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      if (u.pathname === "/data/negocios.csv" && retry++ === 0)
        return route.fulfill({ status: 503, body: "" });
      const file = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
      return route.fulfill({ path: fileURLToPath(new URL(file, root)) });
    });
  const click = (s) => p.locator(s).first().click(),
    nav = (i) => click("nav button:nth-child(" + i + ")");
  const count = () => p.locator("#grid button").count();
  const loadAll = async (total) => {
    for (let attempt = 0; (await count()) < total; attempt++) {
      assert.ok(attempt < 20, "La cuadrícula no completó sus tandas");
      const before = await count();
      await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForFunction(
        (n) => document.querySelectorAll("#grid button").length > n,
        before,
      );
    }
    assert.equal(await count(), total);
    await p.evaluate(() => scrollTo(0, 0));
  };
  const go = async (path = "/") => {
    await p.goto(origin + path);
    await p.waitForFunction(() => {
      const grid = document.querySelector("#grid");
      const empty = document.querySelector("#empty");
      return (
        grid?.getAttribute("aria-busy") === "false" &&
        (grid.querySelector("button") || (empty && !empty.hidden))
      );
    });
  };
  await go("/?cat=CategoriaInexistente");
  if (!live) assert.equal(retry, 2);
  assert.equal(new URL(p.url()).searchParams.has("cat"), false);
  assert.equal(await p.locator('[data-category=""]').getAttribute("aria-pressed"), "true");
  assert.ok(await count());
  const lastCategory = await p.locator(".category-chip").last().textContent();
  await go("/?cat=" + encodeURIComponent(lastCategory));
  const checkSelected = async () => {
    const active = p.locator('.category-chip[aria-pressed="true"]');
    assert.equal(await active.textContent(), lastCategory);
    assert.ok(await active.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const bar = el.parentElement.getBoundingClientRect();
      return rect.left >= bar.left + document.querySelector("#categoryBack").offsetWidth - 1 &&
        rect.right <= bar.right - document.querySelector("#categoryArrow").offsetWidth + 1;
    }));
  };
  await checkSelected();
  await p.click('nav button[aria-label="Premios"]');
  await p.goBack();
  await checkSelected();
  await go();
  await p.waitForFunction(
    () => document.querySelectorAll("#categoryBar .category-chip").length > 1,
  );
  const categories = await p.evaluate(() => {
    const bar = document.querySelector("#categoryBar");
    const arrow = document.querySelector("#categoryArrow");
    const overflow = bar.scrollWidth > bar.clientWidth + 2;
    const atEnd = bar.scrollLeft + bar.clientWidth >= bar.scrollWidth - 3;
    return {
      overflow,
      atEnd,
      arrowHidden: arrow.hidden,
      finePointer: matchMedia("(hover: hover) and (pointer: fine)").matches,
    };
  });
  assert.equal(categories.arrowHidden, !categories.overflow || categories.atEnd || !categories.finePointer);
  const category = p.locator("#categoryBar .category-chip").nth(1);
  await category.scrollIntoViewIfNeeded();
  await category.hover();
  await p.mouse.down();
  assert.equal(
    await category.evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  await p.mouse.up();
  const tile = p.locator("#grid button").first();
  await tile.hover();
  await p.mouse.down();
  assert.equal(await tile.evaluate((el) => getComputedStyle(el).opacity), "1");
  await p.mouse.up();
  await p.keyboard.press("Escape");
  await p.waitForSelector("#post[open]", { state: "detached" });
  await p.getByRole("button", { name: "Todos", exact: true }).click();
  if (categories.overflow && categories.finePointer && !categories.atEnd) {
    for (let attempt = 0; attempt < 10 && !(await p.locator("#categoryArrow").isHidden()); attempt++) {
      const arrow = p.locator("#categoryArrow");
      if (await arrow.isHidden()) break;
      const target = await p.locator("#categoryBar").evaluate(
        (el) =>
          el.scrollLeft +
          Math.min(
            el.clientWidth * 0.68,
            el.scrollWidth - el.scrollLeft - el.clientWidth,
          ),
      );
      if (await arrow.isHidden()) break;
      await arrow.click();
      await p.waitForFunction(
        (destination) =>
          document.querySelector("#categoryBar").scrollLeft >= destination - 0.5 ||
          document.querySelector("#categoryArrow").hidden,
        target,
      );
    }
    assert.equal(await p.locator("#categoryArrow").isHidden(), true);
    const back = p.locator("#categoryBack");
    assert.ok(await back.isVisible());
    for (let step = 0; step < 10 && await back.isVisible(); step++) {
      const left = await p.locator("#categoryBar").evaluate((el) => el.scrollLeft);
      await back.click();
      await p.waitForFunction((previous) =>
        document.querySelector("#categoryBar").scrollLeft < previous, left);
    }
    assert.ok(await back.isHidden());
    await p.waitForFunction(
      () => document.querySelector("#categoryArrow").hidden === false,
    );
  }
  const firstBatch = await count();
  assert.ok(firstBatch > 0 && firstBatch < visibleBusinessIds.length);
  assert.ok(
    (await p.locator("#grid img[loading=lazy]").count()) <
      rows.filter((r) => r.foto).length,
  );
  await loadAll(visibleBusinessIds.length);
  assert.equal(await count(), visibleBusinessIds.length);
  const ids = () =>
    p
      .locator("#grid button")
      .evaluateAll((ts) => ts.map((t) => t.dataset.id).sort());
  assert.deepEqual(await ids(), visibleBusinessIds);
  await p.fill("#searchInput", "Computer Shop Peru");
  await p.waitForFunction(() => document.querySelectorAll("#grid button").length === 1);
  assert.deepEqual(await ids(), ["291"]);
  await p.fill("#searchInput", "GYMSTAMP");
  await p.waitForFunction(() => document.querySelectorAll("#grid button").length === 1);
  assert.deepEqual(await ids(), ["293"]);
  await p.fill("#searchInput", "");
  await p.waitForFunction(() => document.querySelectorAll("#grid button").length > 0);
  await p.mouse.move(Math.min(width - 20, 300), 400);
  await p.mouse.wheel(0, 800);
  await p.waitForFunction(
    () => document.querySelector("header").getBoundingClientRect().bottom <= 1,
  );
  await p.mouse.wheel(0, -24);
  await p.waitForFunction(
    () => document.querySelector("header").getBoundingClientRect().bottom > 1,
  );
  await p.mouse.wheel(0, -1000);
  await p.waitForFunction(
    () => scrollY === 0 && document.querySelector("header").style.transform === "",
  );
  assert.equal(await p.locator('nav button[aria-label="Descuentos"] .discount-dot').count(), 2);
  assert.equal(await p.locator('nav button[aria-label="Descuentos"] .discount-slash').count(), 1);
  const sealBounds = await p
    .locator('nav button[aria-label="Descuentos"] svg > path:not(.discount-slash)')
    .evaluate((el) => {
      const box = el.getBBox();
      return { width: box.width, height: box.height };
    });
  assert.ok(sealBounds.width >= 21 && sealBounds.width <= 21.5);
  assert.ok(Math.abs(sealBounds.width - sealBounds.height) < 0.1);
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] svg').getAttribute("viewBox"),
    "0 0 24 24",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] svg').evaluate((el) => getComputedStyle(el).width),
    "24px",
  );
  assert.deepEqual(
    await p.locator('nav button[aria-label="Descuentos"] .discount-dot').evaluateAll((dots) =>
      dots.map((dot) => [dot.cx.baseVal.value, dot.cy.baseVal.value, Math.round(dot.r.baseVal.value * 100) / 100]),
    ),
    [[8, 8, 2.15], [16, 16, 2.15]],
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] .discount-slash').getAttribute("d"),
    "M17 7 7 17",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] .discount-slash').evaluate((el) => getComputedStyle(el).strokeWidth),
    "2.05px",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] .discount-dot').first().evaluate((el) => getComputedStyle(el).stroke),
    "none",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] svg > path:not(.discount-slash)').evaluate((el) => getComputedStyle(el).strokeWidth),
    "2.05px",
  );
  assert.equal(await p.locator("#installBanner img").count(), 0);
  assert.equal(await p.locator("#installBanner strong").innerText(), "Aplicación Cyber Plaza");
  assert.equal(await p.locator("#installApp").evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
  assert.equal(await p.locator("#installApp").evaluate((el) => getComputedStyle(el).borderTopWidth), "2px");
  assert.equal(await p.locator("#installApp").evaluate((el) => getComputedStyle(el).minHeight), "34px");
  assert.equal(await p.locator("#clearSearch").isHidden(), true);
  await nav(3);
  assert.equal(
    await p.locator('nav button[aria-label="Premios"] svg > path:not(.icon-detail)').first().evaluate((el) => getComputedStyle(el).strokeWidth),
    "2.3px",
  );
  await nav(2);
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] svg > path:not(.discount-slash)').evaluate((el) => getComputedStyle(el).strokeWidth),
    "2.3px",
  );
  await nav(1);
  assert.deepEqual(
    await p.locator('nav button[aria-label="Premios"] svg .icon-detail').evaluateAll(els => els.map(el => getComputedStyle(el).strokeWidth)),
    ["2.05px", "2.05px"],
  );
  await nav(1);
  await click("#filters");
  await p.locator("#floor").focus();
  assert.equal(
    await p.locator("#floor").evaluate((el) => getComputedStyle(el).outlineWidth),
    "2px",
  );
  assert.match(
    await p.locator("#floor").evaluate((el) => getComputedStyle(el).outlineColor),
    /23, 25, 30/,
  );
  assert.equal(
    await p.locator("#floor").evaluate((el) =>
      getComputedStyle(el.closest("label")).outlineStyle,
    ),
    "none",
  );
  await p.keyboard.press("Escape");
  await nav(2);
  assert.equal(await p.locator("#grid .discount-badge").innerText(), "−20%");
  await nav(1);
  const coords = () =>
    p
      .locator("nav svg")
      .evaluateAll((ts) => ts.map((t) => t.getBoundingClientRect().x));
  const start = await coords();
  const checkLayout = async () =>
    assert.equal(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          (!post.open || post.scrollWidth <= post.clientWidth),
      ),
      true,
    );
  await checkLayout();

  assert.ok(
    await p.locator('meta[property="og:image"]').getAttribute("content"),
  );
  assert.ok(await p.locator("link[rel=canonical]").count());
  assert.ok(
    (await p.locator("#grid img[loading=lazy]").count()) <
      rows.filter((r) => r.foto).length,
  );
  await nav(4);
  assert.deepEqual(
    (await p.locator("#panel a, #panel > button").allTextContents()).map((x) =>
      x.trim(),
    ),
    [
      "Solicitar ayuda",
      "Registra tu negocio",
      "Acerca del directorio",
      "Instalar aplicación",
    ],
  );
  await click("#about");
  assert.equal(
    await p.locator("#panel .about-copy").innerText(),
    "Este directorio web es gratuito e independiente. Usa el nombre Cyber Plaza de forma genérica sin que tenga relación con algún lugar comercial o negocio, no usa ni representa alguna marca de terceros. El objetivo de este sitio es dar publicidad gratuita a los negocios locales y permitir que las personas encuentren más rápido lo que necesitan.",
  );
  await p.keyboard.press("Escape");
  await nav(4);
  assert.equal(await p.locator("#panel strong").count(), 0);
  assert.match(
    await p.locator("#panel a").first().getAttribute("href"),
    /51950141414/,
  );
  await click("#install");
  assert.match(await p.innerText("#panel"), /Instalar/);
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => {};
    e.userChoice = Promise.resolve({ outcome: "dismissed" });
    dispatchEvent(e);
  });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
  await nav(4);
  await click("#install");
  await nav(4);
  assert.ok(await p.isVisible("#install"));
  await p.keyboard.press("Escape");
  await p.evaluate(() => dispatchEvent(new Event("appinstalled")));
  await nav(4);
  assert.ok(!(await p.isVisible("#install")));
  await p.keyboard.press("Escape");
  for (const [s, h] of [
    ["toshib nhddgghgfg", "parciales"],
    ["toshbia", "similares"],
    ["laptop toshiba djfj", "parciales"],
    ["zzzzzzzz", "Sin resultados"],
    ["SSA-102", ""],
  ]) {
    await p.fill("input", s);
    assert.ok((await p.innerText("#hint")).includes(h));
    if (h === "Sin resultados") {
      assert.equal(await count(), 0);
      assert.equal(await p.locator('#hint button:has-text("Borrar búsqueda")').count(), 0);
    }
    else assert.ok((await ids()).includes(h ? "117" : "3"));
  }
  assert.equal(await p.locator("#clearSearch").isVisible(), true);
  assert.equal(
    await p.locator("#clearSearch").evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(194, 197, 202)",
  );
  await click("#clearSearch");
  assert.equal(await p.locator("#searchInput").inputValue(), "");
  assert.equal(await p.locator("#clearSearch").isHidden(), true);
  assert.equal(
    await p.locator("#searchInput").evaluate((el) => document.activeElement === el),
    true,
  );
  await nav(1);
  await p.evaluate(() => scrollTo(0, 900));
  const y = await p.evaluate(() => scrollY);
  await p.evaluate(() =>
    document.elementFromPoint(innerWidth / 2, 300).click(),
  );
  await p.waitForSelector("#post[open]");
  await checkLayout();
  if (width <= 760) {
    await p.mouse.move(Math.floor(width / 2), 400);
    for (let i = 0; i < 12; i++) {
      if ((await p.locator("#post article").count()) >= 6) break;
      const before = await p.locator("#post").evaluate((el) => el.scrollTop);
      await p.mouse.wheel(0, 700);
      await p.waitForFunction(
        (top) => document.querySelector("#post").scrollTop > top,
        before,
      );
    }
    await p.waitForSelector("#post article:nth-child(6)");
  } else {
    const url = p.url();
    await p.keyboard.press("ArrowRight");
    assert.notEqual(p.url(), url);
  }
  await p.keyboard.press("Escape");
  await p.waitForSelector("#post", { state: "hidden" });
  assert.equal(await p.evaluate(() => scrollY), y);
  await go("/?negocio=1");
  assert.equal(await p.locator('#post .sheet[data-business="1"] .missing').innerText(), "Sin WhatsApp");
  assert.equal(await p.locator('#post .sheet[data-business="1"] .missing svg').count(), 1);
  await go("/?negocio=265");
  assert.deepEqual(
    (await p.locator('#post .sheet[data-business="265"] .contact-link span').allTextContents()).map((x) =>
      x.trim(),
    ),
    ["Página web", "Instagram", "Facebook"],
  );
  assert.equal(await p.locator('#post .sheet[data-business="265"] .contact-link svg').count(), 3);
  assert.equal(
    await p.locator('#post .sheet[data-business="265"] .contact-links').evaluate((el) => getComputedStyle(el).gap),
    "8px",
  );
  await go("/?negocio=117");
  assert.equal(await p.locator('#post .sheet[data-business="117"] .cta svg').count(), 1);
  assert.equal(
    await p.locator('#post .sheet[data-business="117"] .cta svg').evaluate((el) => getComputedStyle(el).color),
    "rgb(255, 255, 255)",
  );
  assert.equal(await p.locator('#post .sheet[data-business="117"] .contact-number svg').count(), 1);
  assert.equal(
    await p.locator("#post .contact-number strong").first().innerText(),
    "978 529 826",
  );
  assert.equal(
    await p.locator('#post a[href^="tel:"]').first().innerText(),
    "431 4655",
  );
  assert.equal(
    await p.locator('#post a[href^="tel:"]').first().getAttribute("href"),
    "tel:014314655",
  );
  assert.match(
    await p.locator(".cta").first().getAttribute("href"),
    /51978529826/,
  );
  await click(".offer");
  await p.waitForURL("**/?promo=5");
  assert.equal(
    await p.locator("#post .contact-number strong").first().innerText(),
    "978 529 826",
  );
  assert.equal(
    await p.locator('#post a[href^="tel:"]').first().innerText(),
    "431 4655",
  );
  assert.match(await p.innerText("#post"), /1,449.00/);
  assert.match(await p.innerText("#post"), /362.25/);
  assert.equal(await p.locator('#post .sheet[data-promo="5"] .detail-badge').innerText(), "−20%");
  const discountStyle = await p.locator("#post .detail-badge").evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, padding: style.padding };
  });
  assert.notEqual(discountStyle.background, "rgba(0, 0, 0, 0)");
  assert.notEqual(discountStyle.padding, "0px");
  assert.match(
    await p.locator(".cta").first().getAttribute("href"),
    /51978529826/,
  );
  if (width <= 760) {
    const before = await p.locator("#post").evaluate((el) => el.scrollTop);
    await p.mouse.move(Math.floor(width / 2), 400);
    await p.mouse.wheel(0, 500);
    await p.waitForFunction(
      (top) => document.querySelector("#post").scrollTop > top,
      before,
    );
  }
  await click("summary");
  assert.match(await p.innerText("details"), /10210U/);
  assert.equal(await p.locator(".specifications-table tbody tr").count(), 18);
  assert.deepEqual(
    await p.locator(".specifications-table tbody tr").evaluateAll((rows) => {
      const color = (row) => getComputedStyle(row).backgroundColor;
      return [color(rows[0]), color(rows[1])];
    }),
    ["rgb(244, 245, 247)", "rgb(255, 255, 255)"],
  );
  await p.goBack();
  await p.waitForURL("**/?negocio=117");
  await p.goForward();
  await p.waitForURL("**/?promo=5");
  await go("/?negocio=999999");
  await p.waitForSelector("#panel[open]");
  assert.deepEqual(errors, []);
  console.log("OK interfaz", width);
  await p.close();
}
try {
  for (const width of [320, 390, 760, 768, 1366]) await run(width);
  const touch = await browser.newPage({
    viewport: { width: 390, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  touch.setDefaultTimeout(5000);
  if (!live)
    await touch.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      const file = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
      return route.fulfill({ path: fileURLToPath(new URL(file, root)) });
    });
  await touch.goto(origin + "/");
  await touch.waitForFunction(
    () => document.querySelectorAll("#categoryBar .category-chip").length > 1,
  );
  const touchState = await touch.evaluate(() => ({
    overflow: document.querySelector("#categoryBar").scrollWidth > document.querySelector("#categoryBar").clientWidth + 2,
    arrowHidden: document.querySelector("#categoryArrow").hidden,
    coarsePointer: matchMedia("(hover: none) and (pointer: coarse)").matches,
  }));
  assert.equal(touchState.coarsePointer, true);
  assert.equal(touchState.arrowHidden, true);
  assert.equal(touchState.overflow, true);
  const categoryBounds = await touch.locator("#categoryBar").boundingBox();
  const session = await touch.context().newCDPSession(touch);
  const startX = categoryBounds.x + categoryBounds.width - 28;
  const endX = categoryBounds.x + 32;
  const y = categoryBounds.y + categoryBounds.height / 2;
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: startX, y }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: endX, y }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await touch.waitForFunction(
    () => document.querySelector("#categoryBar").scrollLeft > 0,
  );
  assert.ok(await touch.locator("#categoryBack").isHidden());
  console.log("OK categorías táctiles 390");
  await touch.close();
} finally {
  await browser.close();
}
