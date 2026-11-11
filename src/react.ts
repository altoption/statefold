import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { EffectReducer, Reducer, RunEffect, Send, Store } from "./index.js";

/**
 * Runs a reducer as component state. Unlike React's `useReducer`, `send` returns the next state
 * synchronously, so a handler can send an event and act on the result in the same tick.
 */
export function useMachine<S, E>(reducer: Reducer<S, E>, init: () => S): [S, Send<S, E>] {
  const [state, setState] = useState(init);
  const current = useRef(state);
  const send = useCallback(
    (event: E) => {
      const next = reducer(current.current, event);
      current.current = next;
      setState(next);
      return next;
    },
    [reducer],
  );
  return [state, send];
}

/**
 * Runs an effect reducer as component state. Effects are handed to `run` from inside `send`
 * (an event handler), never during render. `send` keeps one identity for the component's life.
 */
export function useEffectMachine<S, E, F>(reducer: EffectReducer<S, E, F>, init: () => S, run: RunEffect<S, E, F>): [S, Send<S, E>] {
  const [state, setState] = useState(init);
  const current = useRef(state);
  const latest = useRef({ reducer, run });
  latest.current = { reducer, run };
  const send: Send<S, E> = useCallback((event) => {
    const step = latest.current.reducer(current.current, event);
    current.current = step.state;
    setState(step.state);
    for (const effect of step.effects) latest.current.run(effect, send);
    return current.current;
  }, []);
  return [state, send];
}

/** Subscribes a component to a store made with `createStore` or `createEffectStore`. */
export function useStore<S, E>(store: Store<S, E>): [S, Send<S, E>] {
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return [state, store.send];
}
