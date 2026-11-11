import type { Step } from "../src/index.js";

// A save form whose transitions ask for the network call instead of making it.
export type SaveState = { phase: "editing" | "saving" | "saved" | "error"; value: string; error: string | null };
export type SaveEvent = { type: "edit"; value: string } | { type: "submit" } | { type: "saved" } | { type: "failed"; message: string };
export type SaveEffect = { type: "save"; value: string } | { type: "toast"; text: string };

export const saveInit = (): SaveState => ({ phase: "editing", value: "", error: null });

const only = (state: SaveState): Step<SaveState, SaveEffect> => ({ state, effects: [] });

export function save(state: SaveState, event: SaveEvent): Step<SaveState, SaveEffect> {
  switch (event.type) {
    case "edit":
      return state.phase === "saving" ? only(state) : only({ phase: "editing", value: event.value, error: null });
    case "submit":
      if (state.phase === "saving" || state.value.trim() === "") return only(state);
      return { state: { ...state, phase: "saving", error: null }, effects: [{ type: "save", value: state.value }] };
    case "saved":
      return state.phase === "saving" ? { state: { ...state, phase: "saved" }, effects: [{ type: "toast", text: "Saved" }] } : only(state);
    case "failed":
      return state.phase === "saving" ? only({ ...state, phase: "error", error: event.message }) : only(state);
  }
}
