import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const fuente = "https://bedelias.udelar.edu.uy/";
const carrera = "INGENIERÍA EN COMPUTACIÓN";

async function entrarAlListado(page) {
  await page.goto(fuente, { waitUntil: "domcontentloaded" });
  await page.locator("a").getByText("PLANES DE ESTUDIO", { exact: true }).hover();
  await page.getByText("Planes de estudio / Previas", { exact: true }).click();
  await page.getByText("TECNOLOGÍA Y CIENCIAS DE LA NATURALEZA", { exact: true }).click();
  await Promise.all([
    page.waitForURL("**/consultaOfertaAcademica02.xhtml*"),
    page.getByText(/FING - FACULTAD DE INGENIER/).click(),
  ]);
}

async function abrirComposicion(page, anio) {
  const filaCarrera = page.locator("tr[data-rk]").filter({
    has: page.getByText(carrera, { exact: true }),
    visible: true,
  });
  const carreras = page.locator("tbody.ui-datatable-data tr:visible");
  await carreras.first().waitFor();
  for (let pagina = 2; !(await filaCarrera.count()); pagina++) {
    const paginaSiguiente = page.locator(".ui-paginator-page:visible").getByText(String(pagina), { exact: true });
    if (!(await paginaSiguiente.count())) throw new Error("No se encontró Ingeniería en Computación en Bedelías.");
    const primeraAnterior = await carreras.first().innerText();
    await paginaSiguiente.first().click();
    await page.waitForFunction(anterior => {
      const primera = [...document.querySelectorAll("tbody.ui-datatable-data tr")]
        .find(fila => fila.getClientRects().length);
      return primera && primera.innerText !== anterior;
    }, primeraAnterior);
  }
  await filaCarrera.getByRole("button", { name: "Alternar fila" }).click();
  const filaPlan = page.locator(".anioPlan:visible").getByText(anio, { exact: true });
  await filaPlan.locator("..").getByTitle("Ver más datos").click();
  await page.locator("table[id='Titulo']").getByText(new RegExp("Plan " + anio)).waitFor();
  await page.locator("li[data-nodetype='Materia']").first().waitFor({ state: "attached" });
}

async function leerUnidades(page) {
  const filas = await page.locator("li[data-nodetype='Materia']").evaluateAll(nodos => nodos.map(nodo => {
    const descripcion = nodo.querySelector(":scope > .ui-treenode-content [title='Código - Nombre - Créd.aportado']")?.textContent.trim();
    const grupo = nodo.parentElement.closest("li[data-nodetype='Grupo']")?.querySelector(":scope > .ui-treenode-content .ui-treenode-label")?.textContent.trim();
    return { descripcion, grupo };
  }));
  if (!filas.length) throw new Error("La composición del plan no contiene unidades curriculares.");
  const registros = new Map();
  for (const { descripcion, grupo } of filas) {
    const partes = descripcion?.match(/^(.+?)\s*-\s*créditos:\s*(\d+(?:[.,]\d+)?)$/iu);
    if (!partes) throw new Error("Bedelías cambió el formato de un registro de la composición.");
    const [identificador, ...nombreCompleto] = partes[1].split(" - ");
    let codigo = identificador;
    let servicio = null;
    if (/^(?:CURE|CENURLN|CUT|CUR|FING|CENUR|CENURSUR|FADU|FAGRO|FCEA|FCIEN|FCS|FHUM|FIC|FQ|FVET)$/iu.test(identificador) && nombreCompleto.length > 1) {
      servicio = identificador;
      codigo = nombreCompleto.shift();
    }
    const nombre = nombreCompleto.join(" - ").trim();
    if (!nombre || !/^[A-Z0-9]+(?:[/-][A-Z0-9]+)*$/iu.test(codigo)) {
      throw new Error("Código o nombre inesperado en la composición: " + descripcion);
    }
    const registro = {
      codigo,
      nombre,
      creditos: Number(partes[2].replace(",", ".")),
      grupo: grupo?.replace(/^\d+\s*-\s*|\s*-\s*min:.*$/giu, "") ?? null,
    };
    if (servicio) registro.servicio = servicio;
    registros.set(JSON.stringify(registro), registro);
  }
  return [...registros.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "es") ||
    (a.servicio ?? "").localeCompare(b.servicio ?? "", "es") ||
    a.nombre.localeCompare(b.nombre, "es") || (a.grupo ?? "").localeCompare(b.grupo ?? "", "es"));
}

const browser = await chromium.launch({ channel: process.env.BEDELIAS_BROWSER || undefined, headless: true });
const planes = {};
try {
  const page = await browser.newPage();
  for (const anio of ["1997", "2025"]) {
    await entrarAlListado(page);
    await abrirComposicion(page, anio);
    planes[anio] = await leerUnidades(page);
    console.log(anio + " · " + planes[anio].length + " registros de unidades por grupo");
  }
} finally {
  await browser.close();
}

const salida = new URL("../datos/bedelias.json", import.meta.url);
await mkdir(new URL(".", salida), { recursive: true });
const lineas = [JSON.stringify({ fuente, carrera }).slice(0, -1) + ',"planes":{'];
for (const [indice, [anio, registros]] of Object.entries(planes).entries()) {
  lineas.push("  " + JSON.stringify(anio) + ": [", ...registros.map((registro, i) =>
    "    " + JSON.stringify(registro) + (i + 1 < registros.length ? "," : "")
  ), indice + 1 < Object.keys(planes).length ? "  ]," : "  ]");
}
lineas.push("}}", "");
await writeFile(salida, lineas.join("\n"));
console.log("Exportación guardada en " + fileURLToPath(salida));
