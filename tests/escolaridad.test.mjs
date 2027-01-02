import assert from "node:assert/strict";
import test from "node:test";
import { interpretarEscolaridad } from "../escolaridad.mjs";

function pagina({ clase = "Resultados Finales e Intermedios", carrera = "INGENIERIA EN COMPUTACION", plan = "1997" } = {}) {
  const filas = [
    [660, [24, "Carrera"], [274, "Plan"]],
    [646, [24, carrera], [274, plan]],
    [615, [190, clase]],
    [591, [25, "Unidad Curricular"], [285, "Créd."], [325, "Actividad"]],
    [585, [461, "Fecha"]],
    [568, [17, "BASICO-TEC,TECNICAS E INTEG."]],
    [554, [29, "ARQUIT, S.OP. Y REDES DE COMP."]],
    [540, [20, "SISTEMAS OPERATIVOS"], [297, "12"], [339, "Curso"], [455, "03/12/2025"], [511, "S/C"]],
    [526, [320, "Resultado Final:"], [455, "***"], [511, "***"]],
    [512, [20, "REDES DE COMPUTADORAS"], [297, "12"], [337, "Examen"], [455, "11/12/2025"]],
    [498, [320, "Resultado Final:"], [455, "11/12/2025"], [511, "Bueno"]],
    [484, [20, "ARQUITECTURA DE COMPUTADORAS"], [297, "12"], [339, "Curso"], [455, "***"]],
    [470, [320, "Resultado Final:"], [455, "***"], [511, "***"]],
    [310, [70, "Créditos Aprobados: 12"], [260, "TOTAL DEL PLAN:"], [446, "Créditos Mínimos: 450"]],
  ];
  return filas.flatMap(([y, ...celdas]) => celdas.map(([x, str]) => ({ str, transform: [1, 0, 0, 1, x, y] })));
}

test("distingue el curso ganado de la aprobación final y omite las actividades sin aprobación", () => {
  const datos = interpretarEscolaridad([pagina()]);
  assert.equal(datos.plan, "1997");
  assert.equal(datos.totalDeclarado, 12);
  assert.deepEqual(datos.materias.map(({ nombre, estado, area }) => [nombre, estado, area]), [
    ["SISTEMAS OPERATIVOS", "curso", "ARQUIT, S.OP. Y REDES DE COMP."],
    ["REDES DE COMPUTADORAS", "final", "ARQUIT, S.OP. Y REDES DE COMP."],
  ]);
});

test("exige la variante con resultados intermedios y una cabecera de Ingeniería en Computación", () => {
  assert.throws(() => interpretarEscolaridad([pagina({ clase: "Resultados Finales" })]), /finales e intermedios/);
  assert.throws(() => interpretarEscolaridad([pagina({ carrera: "INGENIERIA CIVIL" })]), /Ingeniería en Computación/);
  assert.throws(() => interpretarEscolaridad([pagina({ plan: "1987" })]), /Plan 1997 o 2025/);
  assert.equal(interpretarEscolaridad([pagina({ carrera: "INGENIERÍA EN COMPUTACIÓN", plan: "2025" })]).plan, "2025");
});
