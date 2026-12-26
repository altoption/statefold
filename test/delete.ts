import type { Step } from "../src/index.js";

type State =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "done" }
  | { phase: "confirming"; name: string; typed: string }
  | { phase: "error"; message: string };

type Event =
  | { type: "start"; name: string }
  | { type: "type"; value: string }
  | { type: "confirm" | "cancel" | "retry" | "succeeded" }
  | { type: "failed"; message: string };

type Effect = { type: "delete" };

export const init = (): State => ({ phase: "idle" });
export const canConfirm = (s: State) =>
  s.phase === "confirming" && s.name.trim() !== "" && s.typed === s.name;

export function deletion(s: State, e: Event): Step<State, Effect> {
  if (e.type === "start" && s.phase === "idle")
    return { state: { phase: "confirming", name: e.name, typed: "" }, effects: [] };
  if (e.type === "type" && s.phase === "confirming")
    return { state: { ...s, typed: e.value }, effects: [] };
  if (e.type === "cancel" && (s.phase === "confirming" || s.phase === "error"))
    return { state: init(), effects: [] };
  if ((e.type === "confirm" && canConfirm(s)) ||
      (e.type === "retry" && s.phase === "error"))
    return { state: { phase: "running" }, effects: [{ type: "delete" }] };
  if (e.type === "succeeded" && s.phase === "running")
    return { state: { phase: "done" }, effects: [] };
  if (e.type === "failed" && s.phase === "running")
    return { state: { phase: "error", message: e.message }, effects: [] };
  return { state: s, effects: [] };
}
