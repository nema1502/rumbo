/** Una marca por campo y documento, aunque se cierre la ficha y vuelva a abrirse. */
export function markFirstChange(field: "name" | "date") {
  const name = field === "name" ? "rumbo:armar:first-name-change" : "rumbo:armar:first-date-change";
  if (performance.getEntriesByName(name, "mark").length === 0) performance.mark(name);
}
