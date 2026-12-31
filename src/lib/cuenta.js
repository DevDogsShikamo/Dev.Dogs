// What each client owes and whose each dog is, worked out of the lists already read (docs/sdd/TASK-058.md).
// `pendientes` and `duenos` are the ones of empresa.store.
const tiene = (texto, q) => (texto || "").toLowerCase().includes(q.toLowerCase()); // like `contains` of Muten

// One row for each account, the largest first. The account is the principal owner's; a dog without one has its own.
export function deudores(pendientes) {
  const cuentas = new Map();
  for (const p of pendientes) {
    const id = p.duenoId || p.perroId, c = cuentas.get(id) ?? { id, nombre: p.duenoId ? p.dueno : p.perro, perros: new Set(), n: 0, monto: 0 };
    if (p.duenoId) c.perros.add(p.perro);
    c.n += 1;
    c.monto += p.monto;
    cuentas.set(id, c);
  }
  return [...cuentas.values()].map((c) => ({ ...c, perros: [...c.perros].join(", ") })).sort((a, b) => b.monto - a.monto);
}
// id = a client, or a dog.
export const debe = (pendientes, id) => pendientes.reduce((t, p) => t + (p.duenoId === id || p.perroId === id ? p.monto : 0), 0);
// The dogs whose account a client has, as "id id"; anything else is a dog, and its account is its own.
export const perrosDeCuenta = (duenos, id) => duenos.filter((d) => d.id === id && d.rol === "principal").map((d) => d.perroId).join(" ") || id;
// The dogs of the account that is open in a page, "" = none: what CuentaBridge reads before it is touched.
export const perrosAbiertos = (duenos, seccion, cliente, perro) => (seccion === "perros" ? perro : seccion === "clientes" && cliente ? perrosDeCuenta(duenos, cliente).replace(cliente, "") : "") || "";
export const nombresPerros = (duenos, id) => duenos.filter((d) => d.id === id).map((d) => d.perro).join(", ");
// The two searches: the clients by the name of a dog and the dogs by the name of an owner, as "id id".
export const duenosPorPerro = (duenos, q) => (q ? duenos.filter((d) => tiene(d.perro, q)).map((d) => d.id).join(" ") : "");
export const perrosPorDueno = (duenos, q) => (q ? duenos.filter((d) => tiene(d.nombre, q)).map((d) => d.perroId).join(" ") : "");
