import { describe, expect, it, vi } from "vitest";
import { createEffectStore, createStore, replay, replayEffects } from "../src/index.js";
import { canConfirm, confirm, confirmInit } from "./confirm.js";
import { save, saveInit, type SaveEffect, type SaveEvent, type SaveState } from "./save.js";

describe("replay", () => {
  it("folds events into the final state", () => {
    const state = replay(confirm, confirmInit(), [
      { type: "start", action: "delete", requireText: "Acme" },
      { type: "type", value: "Acme" },
      { type: "confirm" },
      { type: "succeeded" },
    ]);
    expect(state.phase).toBe("done");
  });

  it("an event that does not apply returns the same state object", () => {
    const started = replay(confirm, confirmInit(), [{ type: "start", action: "delete", requireText: "Acme" }]);
    expect(canConfirm(started)).toBe(false);
    expect(confirm(started, { type: "confirm" })).toBe(started);
  });
});

describe("replayEffects", () => {
  it("collects the effects the machine asked for, in order, without running them", () => {
    const { state, effects } = replayEffects(save, saveInit(), [{ type: "edit", value: "hello" }, { type: "submit" }, { type: "submit" }, { type: "saved" }]);
    expect(state.phase).toBe("saved");
    expect(effects).toEqual([{ type: "save", value: "hello" }, { type: "toast", text: "Saved" }]);
  });
});

describe("createStore", () => {
  it("notifies listeners on change only, and stops after unsubscribe", () => {
    const store = createStore(confirm, confirmInit());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.send({ type: "confirm" });
    expect(listener).not.toHaveBeenCalled();
    const next = store.send({ type: "start", action: "delete" });
    expect(next).toBe(store.getState());
    expect(listener).toHaveBeenCalledExactlyOnceWith(next);
    unsubscribe();
    store.send({ type: "cancel" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("createEffectStore", () => {
  it("runs effects after the state is committed, and an effect can send the follow-up event", () => {
    const seen: Array<{ effect: SaveEffect; phase: SaveState["phase"] }> = [];
    const store = createEffectStore<SaveState, SaveEvent, SaveEffect>(save, saveInit(), (effect, send) => {
      seen.push({ effect, phase: store.getState().phase });
      if (effect.type === "save") send({ type: "saved" });
    });
    store.send({ type: "edit", value: "hello" });
    const after = store.send({ type: "submit" });
    expect(after.phase).toBe("saved");
    expect(seen).toEqual([
      { effect: { type: "save", value: "hello" }, phase: "saving" },
      { effect: { type: "toast", text: "Saved" }, phase: "saved" },
    ]);
  });

  it("an effect can report back later", async () => {
    const store = createEffectStore<SaveState, SaveEvent, SaveEffect>(save, { ...saveInit(), value: "x" }, (effect, send) => {
      if (effect.type === "save") void Promise.resolve().then(() => send({ type: "failed", message: "offline" }));
    });
    expect(store.send({ type: "submit" }).phase).toBe("saving");
    await Promise.resolve();
    expect(store.getState()).toMatchObject({ phase: "error", error: "offline" });
  });
});
