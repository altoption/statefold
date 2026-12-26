import { renderHook, act } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { replayEffects } from "../src/index.js";
import { useEffectMachine } from "../src/react.js";
import { deletion, init } from "./delete.js";

const start = { type: "start", name: "Acme" } as const;
const typed = { type: "type", value: "Acme" } as const;
const confirm = { type: "confirm" } as const;

it("requests one delete even if confirmed twice before React renders", () => {
  const run = vi.fn();
  const { result } = renderHook(() => useEffectMachine(deletion, init, run));
  const send = result.current[1];
  act(() => {
    send(start);
    send(typed);
    send(confirm);
    send(confirm);
    send({ type: "cancel" });
  });
  expect(run).toHaveBeenCalledExactlyOnceWith({ type: "delete" }, send);
  expect(result.current[0].phase).toBe("running");
});

it("ignores the wrong name, cancellation followed by confirm, and late results", () => {
  expect(replayEffects(deletion, init(), [
    start, { type: "type", value: "Other" }, confirm, typed,
    { type: "cancel" }, confirm, { type: "succeeded" },
  ])).toEqual({ state: init(), effects: [] });
});

it("allows only an explicit retry after failure and ignores repeats after success", () => {
  const failure = replayEffects(deletion, init(), [
    start, typed, confirm, { type: "failed", message: "offline" }, confirm,
  ]);
  expect(failure).toEqual({
    state: { phase: "error", message: "offline" }, effects: [{ type: "delete" }],
  });
  expect(replayEffects(deletion, failure.state, [
    { type: "retry" }, { type: "retry" }, { type: "succeeded" }, confirm, { type: "retry" },
  ])).toEqual({ state: { phase: "done" }, effects: [{ type: "delete" }] });
});
