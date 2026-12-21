import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  for (const width of [320, 390, 768, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:4173/moderno/");
    await page.locator("#grid button").first().waitFor();
    await page.locator('nav button').nth(1).click();
    assert.equal(new URL(page.url()).pathname, "/moderno/");
    await page.locator('nav button').nth(2).click();
    assert.equal(new URL(page.url()).pathname, "/moderno/");
    await page.locator('nav button').first().click();
    assert.equal(new URL(page.url()).pathname, "/moderno/");
    await page.locator("#grid button").first().click();
    await page.locator("#post[open]").waitFor();
    const detail = page.url();
    assert.match(detail, /\/moderno\/\?negocio=/);
    await page.reload();
    await page.locator("#post[open]").waitFor();
    assert.equal(new URL(page.url()).pathname, "/moderno/");
    assert.deepEqual(errors, []);
    await page.close();
    console.log("OK /moderno navegación y ficha", width);
  }
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4173/");
  assert.match(await page.title(), /Directorio/);
  assert.ok(await page.locator('[data-view="promos"]').count());
  await page.goto("http://127.0.0.1:4173/moderno/404.html");
  assert.equal(await page.locator("a.home").getAttribute("href"), "/moderno/");
  console.log("OK clásica y retorno de 404");
  await page.close();
} finally {
  await browser.close();
}
