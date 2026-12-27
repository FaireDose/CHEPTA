/**
 * The words of the cost estimate that a person reads: sizes by name instead of the program's fields, references kept apart from the sentence, and the
 * design pressure in words (docs/models/cost.md, "What a person reads").
 */
import { ITEM_KINDS } from "./items.js";
import { MACHINE_KINDS } from "./machine.js";

// ------------------------------------------------------------ references
/** Mark a reference (a decision, a section, a file) inside a text; splitReferences takes it out again before anyone reads the text. */
export const reference = r => ` ⟦${r}⟧`;
/** { text, references }: the sentence without its marked references, and those as a list. */
export function splitReferences(text) {
  const references = [];
  return { text: text.replace(/ ?⟦([^⟧]*)⟧/g, (all, r) => { references.push(r); return ""; }), references };
}

// ------------------------------------------------------------ sizes
const OTHER = { pressure_bar: "design pressure", material: "material" };
/** A field of a machine in words: { name: "volume", unit: "m³" }. field: "volume_m3", "size.volume_m3" or "pressure_bar". */
export function sizeWords(m, field) {
  const k = field.replace(/^size\./, ""), d = MACHINE_KINDS[m.kind]?.[k];
  if (d) return { name: d.text.replace(/: .*/, ""), unit: ["text", "true or false", "trays", "tubes"].includes(d.unit) ? "" : d.unit };
  const item = ITEM_KINDS[m.item_kind]?.size[k]?.split(", ");
  return item ? { name: item[0], unit: item[1] ?? "" } : { name: OTHER[k] ?? k, unit: "" };
}
/** "volume (m³)" */
export const sizeName = (m, field) => { const { name, unit } = sizeWords(m, field); return unit ? `${name} (${unit})` : name; };

// ------------------------------------------------------------ the design pressure
/**
 * The design pressure of a machine for people: "11.7 bar" (above atmosphere), "vacuum", "2.69 bar in the shell, vacuum in the tubes" where one side of an
 * exchanger has pressure and the other a vacuum, "1.7 bar, also a vacuum" where one wall sees both, "atmospheric"; "" where none is known.
 */
export function pressureText(m) {
  const bar = x => `${+x.toPrecision(3)} bar`, s = m.size ?? {}, side = m.vacuum ? m.vacuum_side : null;
  if (side === "shell" || side === "tubes") {
    const [low, other, where] = side === "tubes" ? [s.p_tube_bar, s.p_shell_bar, "shell"] : [s.p_shell_bar, s.p_tube_bar, "tubes"];
    if (!(low > 0) && other > 0) return `${bar(other)} in the ${where}, vacuum in the ${side}`;
  }
  const p = m.pressure_bar == null ? null : Math.max(m.pressure_bar, s.p_shell_bar ?? 0, s.p_tube_bar ?? 0);
  if (p == null) return m.vacuum ? "vacuum" : "";
  if (m.vacuum) return p > 0 ? `${bar(p)}, also a vacuum` : "vacuum";
  return p > 0 ? bar(p) : "atmospheric";
}
