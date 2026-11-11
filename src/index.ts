/** A state machine: a pure function from the current state and an event to the next state. */
export type Reducer<S, E> = (state: S, event: E) => S;

/** What an effect reducer returns: the next state, plus effects described as plain data. */
export type Step<S, F> = { state: S; effects: readonly F[] };

/** A state machine whose transitions also ask for side effects, without performing them. */
export type EffectReducer<S, E, F> = (state: S, event: E) => Step<S, F>;

/** Sends an event and returns the state after it. */
export type Send<S, E> = (event: E) => S;

/** Performs one effect. It may call `send`, now or later, to report what happened. */
export type RunEffect<S, E, F> = (effect: F, send: Send<S, E>) => void;

export type Store<S, E> = {
  getState(): S;
  send: Send<S, E>;
  /** Calls `listener` after every state change. Returns the unsubscribe function. */
  subscribe(listener: (state: S) => void): () => void;
};

/** Folds events through a reducer. Use it in tests: `replay(machine, init(), [...events])`. */
export function replay<S, E>(reducer: Reducer<S, E>, initial: S, events: readonly E[]): S {
  return events.reduce(reducer, initial);
}

/** Folds events through an effect reducer and collects every effect it asked for, in order. */
export function replayEffects<S, E, F>(reducer: EffectReducer<S, E, F>, initial: S, events: readonly E[]): { state: S; effects: F[] } {
  const effects: F[] = [];
  let state = initial;
  for (const event of events) {
    const step = reducer(state, event);
    state = step.state;
    effects.push(...step.effects);
  }
  return { state, effects };
}

/**
 * Holds the state of an effect reducer outside any UI framework. Each `send` commits the new
 * state, notifies listeners, then hands the effects to `run` in order. `send` returns the state
 * after the event and after anything its effects sent synchronously.
 */
export function createEffectStore<S, E, F>(reducer: EffectReducer<S, E, F>, initial: S, run: RunEffect<S, E, F>): Store<S, E> {
  let state = initial;
  const listeners = new Set<(state: S) => void>();
  const send: Send<S, E> = (event) => {
    const step = reducer(state, event);
    if (!Object.is(step.state, state)) {
      state = step.state;
      for (const listener of [...listeners]) listener(state);
    }
    for (const effect of step.effects) run(effect, send);
    return state;
  };
  return {
    getState: () => state,
    send,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const NO_EFFECTS: readonly never[] = [];

/** Holds the state of a plain reducer outside any UI framework. */
export function createStore<S, E>(reducer: Reducer<S, E>, initial: S): Store<S, E> {
  return createEffectStore<S, E, never>((state, event) => ({ state: reducer(state, event), effects: NO_EFFECTS }), initial, () => {});
}
