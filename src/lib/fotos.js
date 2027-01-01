// The picture of a person or a business in fotos.lista ("" = none: its letter shows). docs/sdd/TASK-059.md
export const fotoDe = (lista, id) => lista.find((f) => f.id === id)?.url || "";
