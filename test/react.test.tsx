import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStore } from "../src/index.js";
import { useEffectMachine, useMachine, useStore } from "../src/react.js";
import { confirm, confirmInit } from "./confirm.js";
import { save, saveInit, type SaveEffect } from "./save.js";

describe("useMachine", () => {
  it("send returns the next state at once, and two sends in one handler both apply", () => {
    const { result } = renderHook(() => useMachine(confirm, confirmInit));
    const send = result.current[1];
    act(() => {
      expect(send({ type: "start", action: "delete" }).phase).toBe("confirming");
      expect(send({ type: "confirm" }).phase).toBe("running");
    });
    expect(result.current[0].phase).toBe("running");
    expect(result.current[1]).toBe(send);
  });
});

describe("useEffectMachine", () => {
  it("hands effects to the latest run, and keeps one send across renders", () => {
    const first = vi.fn();
    const second = vi.fn<(effect: SaveEffect) => void>();
    const { result, rerender } = renderHook(({ run }) => useEffectMachine(save, saveInit, run), { initialProps: { run: first } });
    const send = result.current[1];
    rerender({ run: second });
    act(() => {
      send({ type: "edit", value: "hello" });
      send({ type: "submit" });
    });
    expect(result.current[0].phase).toBe("saving");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith({ type: "save", value: "hello" }, send);
    expect(result.current[1]).toBe(send);
  });
});

describe("useStore", () => {
  it("re-renders when the store changes from outside the component", () => {
    const store = createStore(confirm, confirmInit());
    const { result } = renderHook(() => useStore(store));
    act(() => void store.send({ type: "start", action: "delete" }));
    expect(result.current[0].phase).toBe("confirming");
  });
});
