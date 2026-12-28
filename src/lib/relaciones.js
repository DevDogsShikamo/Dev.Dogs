// Rows of `perros` -> what the dog lists show: every dog with how many relations it has and the worst one, and the
// relations flattened, one row per dog and direction (catalogo.perros / catalogo.relaciones). A relation counts for
// both dogs even when only one of them stores it; one with a dog that is not in the list (deleted) is left out.
// foto(id, foto_at) gives the picture. Used by DataBootstrap (walker) and EmpresaBridge (business).
const GRAVEDAD = { cuidado: 1, tolera: 2, no_tolera: 3 };

export function perrosDe(filas, foto) {
  const porId = new Map(filas.map((r) => [r.id, r]));
  const union = new Map(filas.map((r) => [r.id, new Map()]));
  const poner = (a, b, e) => {
    if (a === b || !union.has(a) || !porId.has(b) || union.get(a).has(b)) return;
    union.get(a).set(b, { nivel: e.nivel || "no_tolera", nota: e.nota || "", motivo: e.motivo || "" });
  };
  for (const r of filas) for (const e of r.incompatibles || []) {
    if (!e) continue;
    const otro = e.id || e; // old rows hold the bare id
    poner(r.id, otro, e);
    poner(otro, r.id, e);
  }
  const perros = filas.map((r) => {
    const rel = [...union.get(r.id).values()];
    return {
      id: r.id, nombre: r.nombre || "", raza: r.raza || "", tamano: r.tamano || "",
      conducta: r.conducta || "", tips: r.tips || "", foto: foto(r.id, r.foto_at),
      sociabilidad: r.sociabilidad || "", celo: !!r.en_celo, contagio: !!r.enfermedad_contagiosa, certificado: r.certificado_salud || "",
      relN: rel.length, relWorst: rel.reduce((peor, x) => ((GRAVEDAD[x.nivel] || 0) > (GRAVEDAD[peor] || 0) ? x.nivel : peor), ""),
    };
  });
  const relaciones = filas.flatMap((r) => [...union.get(r.id)].map(([id, x]) => {
    const o = porId.get(id);
    return { id: r.id + "|" + id, deId: r.id, aId: id, aNombre: o.nombre || "", aFoto: foto(o.id, o.foto_at), aRaza: o.raza || "", ...x };
  }));
  return { perros, relaciones };
}
