import { chromium, devices } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
const origin = "http://127.0.0.1:4173/ig";
const contexts = [];
try {
  const desktop = await browser.newContext({ viewport: { width: 390, height: 800 } });
  contexts.push(desktop);
  const page = await desktop.newPage();
  await page.route("**/promociones.csv", route => route.abort());
  await page.goto(origin);
  await page.locator("#grid button").first().waitFor({ timeout: 15000 });
  assert.ok(await page.locator("#grid button").count(), "Negocios carga aunque promociones falle");
  await page.waitForTimeout(4000);
  await page.unroute("**/promociones.csv");
  const recovered = page.waitForResponse(response => response.url().includes("/promociones.csv") && response.status() === 200);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await recovered;
  await page.locator('nav button').nth(1).click();
  await page.waitForFunction(() => !document.querySelector("#sectionStatus")?.textContent.includes("Reconectando"), null, { timeout: 15000 });
  assert.equal(await page.locator("#sectionStatus button").count(), 0, "Promociones se recupera");
  assert.equal(await page.locator("#installBanner").count(), 0, "Sin aviso de instalación fuera del menú");
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => {
      window.__installPrompted = true;
    };
    e.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(e);
  });
  await page.locator("nav button").nth(3).click();
  await page.locator("#install").click();
  assert.ok(await page.evaluate(() => window.__installPrompted), "Instalar desde el menú usa la oferta nativa");
  await page.locator("nav button").nth(3).click();
  assert.ok(await page.locator("#install").isVisible(), "Cancelar conserva la instalación en el menú");
  await page.locator("#panel").evaluate(panel => panel.close());
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => {};
    e.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(e);
  });
  await page.locator("nav button").nth(3).click();
  await page.locator("#install").click();
  await page.locator("nav button").nth(3).click();
  assert.ok(await page.locator("#install").isHidden(), "La aceptación oculta la instalación en el menú");
  console.log("OK recuperación e instalación en escritorio");

  const isolated = await browser.newContext();
  contexts.push(isolated);
  const offers = await isolated.newPage();
  await offers.route("**/negocios.csv", route => route.abort());
  await offers.goto(origin + "/?tipo=descuentos");
  await offers.waitForFunction(() => document.querySelector("#grid")?.getAttribute("aria-busy") === "false", null, { timeout: 15000 });
  assert.ok(await offers.locator("#grid button").count() || await offers.locator("#empty").isVisible(), "Descuentos responde aunque negocios falle");
  await offers.waitForTimeout(4000);
  await offers.unroute("**/negocios.csv");
  const businessesRecovered = offers.waitForResponse(response => response.url().includes("/negocios.csv") && response.status() === 200);
  await offers.evaluate(() => window.dispatchEvent(new Event("online")));
  await businessesRecovered;
  await offers.locator("nav button").first().click();
  await offers.locator("#grid button").first().waitFor({ timeout: 15000 });
  console.log("OK recuperación de negocios");

  const mobile = await browser.newContext({ ...devices["iPhone 13"] });
  contexts.push(mobile);
  const iphone = await mobile.newPage();
  await iphone.goto(origin);
  assert.equal(await iphone.locator("#installBanner").count(), 0);
  await iphone.locator("nav button").nth(3).click();
  await iphone.locator("#install").click();
  assert.match(await iphone.locator("#panel").innerText(), /Safari.*Compartir.*Añadir a pantalla de inicio/s);
  console.log("OK guía de instalación en iPhone simulado");
} finally {
  await Promise.all(contexts.map(context => context.close()));
  await browser.close();
}
