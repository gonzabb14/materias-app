const fechaAprobacion = /^\d{2}\/\d{2}\/\d{4}$/;

export function normalizarNombre(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function agruparFilas(items) {
  const filas = [];
  for (const item of items.filter(item => item.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
    const [, , , , x, y] = item.transform;
    let fila = filas.at(-1);
    if (!fila || Math.abs(fila.y - y) > 2) {
      fila = { y, celdas: [] };
      filas.push(fila);
    }
    fila.celdas.push({ x, texto: item.str.trim() });
  }
  for (const fila of filas) fila.celdas.sort((a, b) => a.x - b.x);
  return filas;
}

function cabecera(filas) {
  const celdas = filas.flatMap(({ y, celdas }) => celdas.map(celda => ({ y, ...celda })));
  const inferior = (etiqueta, patron) => {
    const celda = celdas.find(celda => normalizarNombre(celda.texto) === etiqueta);
    return celda && celdas.find(({ x, y, texto }) => Math.abs(x - celda.x) < 5 &&
      celda.y - y > 4 && celda.y - y < 26 && patron.test(normalizarNombre(texto)));
  };
  const carrera = inferior("CARRERA", /^INGENIERIA EN COMPUTACION$/);
  const plan = inferior("PLAN", /^(?:1997|2025)$/);
  if (!carrera || !plan) {
    throw new Error("Elegí una escolaridad de Ingeniería en Computación del Plan 1997 o 2025.");
  }
  if (!celdas.some(celda => normalizarNombre(celda.texto) === "RESULTADOS FINALES E INTERMEDIOS")) {
    throw new Error("Elegí la escolaridad de Bedelías con resultados finales e intermedios.");
  }
  return plan.texto;
}

function tablaDePagina(filas) {
  const unidad = filas.find(fila => fila.celdas.some(celda => normalizarNombre(celda.texto) === "UNIDAD CURRICULAR"));
  if (!unidad) return [];
  const encabezado = filas.filter(({ y }) => Math.abs(y - unidad.y) < 12).flatMap(fila => fila.celdas);
  const credito = encabezado.find(celda => normalizarNombre(celda.texto) === "CRED");
  const actividad = encabezado.find(celda => normalizarNombre(celda.texto) === "ACTIVIDAD");
  const fecha = encabezado.find(celda => normalizarNombre(celda.texto) === "FECHA");
  if (!credito || !actividad || !fecha) {
    throw new Error("La tabla de resultados intermedios tiene un formato que todavía no se reconoce.");
  }
  return filas.filter(({ y }) => y < unidad.y - 12).map(({ celdas }) => ({
    izquierda: celdas.filter(({ x }) => x < credito.x - 12),
    creditos: celdas.find(({ x, texto }) => x >= credito.x - 12 && x < actividad.x - 10 && /^\d+$/.test(texto)),
    final: celdas.some(({ x, texto }) => Math.abs(x - actividad.x) < 45 && normalizarNombre(texto) === "RESULTADO FINAL"),
    curso: celdas.some(({ x, texto }) => Math.abs(x - actividad.x) < 45 && normalizarNombre(texto) === "CURSO"),
    aprobacion: celdas.some(({ x, texto }) => Math.abs(x - fecha.x) < 20 && fechaAprobacion.test(texto)),
    tieneOtrasCeldas: celdas.some(({ x }) => x >= credito.x - 12),
  }));
}

export function interpretarEscolaridad(paginas) {
  const filas = paginas.map(agruparFilas);
  const plan = cabecera(filas[0] ?? []);
  const materias = [];
  let area = "";
  let actual = null;
  let reconocioTabla = false;
  let totalDeclarado = null;
  for (const pagina of filas) {
    const resumen = pagina.find(fila => fila.celdas.some(celda => normalizarNombre(celda.texto) === "TOTAL DEL PLAN"));
    const resumenTexto = resumen?.celdas.map(celda => celda.texto).join(" ") ?? "";
    const total = resumenTexto.match(/Créditos Aprobados:\s*(\d+)/i);
    if (total) totalDeclarado = Number(total[1]);
    const tabla = tablaDePagina(pagina);
    reconocioTabla ||= tabla.length > 0;
    for (const fila of tabla) {
      if (fila.creditos && fila.izquierda.length) {
        actual = {
          nombre: fila.izquierda.map(celda => celda.texto).join(" "),
          creditos: Number(fila.creditos.texto),
          area,
          estado: null,
        };
        materias.push(actual);
      } else if (!fila.tieneOtrasCeldas && fila.izquierda.length === 1) {
        const { x, texto } = fila.izquierda[0];
        if (x >= 25 && x < 38) {
          area = texto;
          actual = null;
        } else if (x >= 13 && x < 20) {
          area = normalizarNombre(texto) === "MATERIAS OPCIONALES" ? texto : "";
          actual = null;
        }
      }
      if (!actual || !fila.aprobacion) continue;
      if (fila.final) actual.estado = "final";
      if (fila.curso && !actual.estado) actual.estado = "curso";
    }
  }
  if (!reconocioTabla || materias.length === 0) {
    throw new Error("No se pudieron leer las unidades curriculares de la escolaridad.");
  }
  return { plan, materias: materias.filter(({ estado }) => estado), totalDeclarado };
}

export async function leerEscolaridad(archivo) {
  const pdfjs = await import("./node_modules/pdfjs-dist/legacy/build/pdf.mjs?v=28");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs?v=28", import.meta.url).href;
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), disableFontFace: true });
  try {
    const pdf = await tarea.promise;
    const paginas = [];
    for (let indice = 1; indice <= pdf.numPages; indice++) {
      const pagina = await pdf.getPage(indice);
      const lector = pagina.streamTextContent().getReader();
      const items = [];
      try {
        while (true) {
          const { done, value } = await lector.read();
          if (done) break;
          items.push(...value.items);
        }
      } finally {
        lector.releaseLock();
      }
      paginas.push(items);
    }
    return interpretarEscolaridad(paginas);
  } finally {
    await tarea.destroy();
  }
}
