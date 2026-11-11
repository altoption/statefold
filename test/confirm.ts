// A confirm dialog: optionally make the user type a name before a destructive action runs.
export type ConfirmState = {
  phase: "idle" | "confirming" | "running" | "done" | "error";
  action: string | null;
  requireText: string | null;
  typed: string;
  error: string | null;
};

export type ConfirmEvent =
  | { type: "start"; action: string; requireText?: string }
  | { type: "type"; value: string }
  | { type: "cancel" }
  | { type: "confirm" }
  | { type: "succeeded" }
  | { type: "failed"; message: string };

export const confirmInit = (): ConfirmState => ({ phase: "idle", action: null, requireText: null, typed: "", error: null });

export const canConfirm = (s: ConfirmState) => s.phase === "confirming" && (s.requireText === null || s.typed.trim() === s.requireText);

export function confirm(state: ConfirmState, event: ConfirmEvent): ConfirmState {
  switch (event.type) {
    case "start":
      if (state.phase === "running") return state;
      return { ...confirmInit(), phase: "confirming", action: event.action, requireText: event.requireText ?? null };
    case "type":
      return state.phase === "confirming" || state.phase === "error" ? { ...state, phase: "confirming", typed: event.value, error: null } : state;
    case "cancel":
      return state.phase === "running" ? state : confirmInit();
    case "confirm":
      if (state.phase === "error") return confirm({ ...state, phase: "confirming" }, event);
      return canConfirm(state) ? { ...state, phase: "running", error: null } : state;
    case "succeeded":
      return state.phase === "running" ? { ...state, phase: "done", typed: "", error: null } : state;
    case "failed":
      return state.phase === "running" ? { ...state, phase: "error", error: event.message } : state;
  }
}
