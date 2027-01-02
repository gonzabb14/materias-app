const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const destino = path.join(raiz, "dist");
const pdfjs = "node_modules/pdfjs-dist";
const archivos = [
  "index.html", "app.js", "escolaridad.mjs", "materias.json", "style.css", "icons",
  pdfjs + "/LICENSE", pdfjs + "/legacy/build/pdf.mjs", pdfjs + "/legacy/build/pdf.worker.mjs",
];

for (const archivo of archivos) {
  const salida = path.join(destino, archivo);
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.cpSync(path.join(raiz, archivo), salida, { recursive: true });
}
