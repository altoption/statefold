![Statefold](docs/statefold.svg)

# One React screen. One place to read its rules.

**If a user hits Enter twice, how many deletes do you send?**

A disabled button tells you what the screen looks like. To find out what the second submit actually does, you might have to trace a handler, a loading flag and an effect that watches it. With Statefold, you can answer that question in a test before you even write the component.

```ts
const { state, effects } = replayEffects(deletion, init(), [
  { type: "start", name: "Acme" },
  { type: "type", value: "Acme" },
  { type: "confirm" },
  { type: "confirm" },
]);

expect(state.phase).toBe("running");
expect(effects).toEqual([{ type: "delete" }]);
```

Both clicks end in `running`. **Only the first asks for a delete.** The test checks both facts without mounting React, mocking a network call or waiting on a timer.

[React walkthrough](#build-a-delete-dialog) · [For coding agents](#give-your-coding-agent-a-reproducible-bug) · [API](#api) · [Tests](test/delete.test.ts)

```sh
npm install statefold
```

**328 B core · 332 B optional React hooks** (minified and gzipped) · Zero runtime dependencies in the core · TypeScript and JavaScript · ESM and CommonJS

## What changes in your component

Statefold is a small library for writing state machines as plain reducers. The component sends events and renders the current phase. A reducer decides which events are allowed and can describe any work they should trigger.

| Question | Where to look |
| --- | --- |
| Can this form be saving and showing a previous failure? | A single `phase` replaces competing booleans. TypeScript can restrict the error message to the error phase. |
| Can I use the result in this handler? | `send(event)` returns the next machine state immediately. React renders on its own schedule. |
| Which click made the request? | The accepted transition returns an effect as data. A runner performs it from `send`, outside render. |
| What did the agent change? | Review the transition and the event sequence that exercises it, even if the JSX also changed. |

If you already use `useReducer`, you know the pattern. Statefold adds a synchronous return value, a way to run effects directly from transitions, and helpers for replaying events. You can adopt it for one troublesome dialog without introducing a provider or moving the rest of the app into a store.

## Give your coding agent a reproducible bug

Try this task with Claude Code, Codex or your editor’s agent.

> A user presses Enter twice while deleting a project. Write a failing replay test that sends both confirmations before the request finishes. Assert that only one delete is requested. Keep retry available after a failure. Fix the transition, then show me the test and the rule that changed.

That last sentence makes review concrete. A patch that merely disables the button leaves the replay test red. A patch that blocks every future attempt fails the retry case. The same small test gives the next agent a way to check its change.

The package ships an [agent guide](AGENTS.md). Add this to your project’s `AGENTS.md` or `CLAUDE.md`:

```md
When a React flow has conflicting flags, async results or rules spread
across handlers, read node_modules/statefold/AGENTS.md. Reproduce the
bug as a sequence of events first. Assert the final state and requested
effects. Leave independent inputs and toggles alone.
```

## Build a delete dialog

### 1. Define the rules in TypeScript

The user must type the project name. Once deletion starts, a second confirmation and a cancel both do nothing. After failure, only an explicit retry starts another request.

Save this as `delete.ts`. It is the [machine used in the tests](test/delete.ts).

```ts
import type { Step } from "statefold";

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
```

The key distinction is **entering** `running` versus **already being** there. Checking the phase returned by `send` alone cannot distinguish those cases. The reducer emits the effect only on entry. Every ignored event returns the same state and an empty effect list.

### 2. Connect it to React

```tsx
import { useEffectMachine } from "statefold/react";
import { canConfirm, deletion, init } from "./delete";

type Props = { name: string; onDelete: () => Promise<void> };

export function DeleteButton({ name, onDelete }: Props) {
  const [state, send] = useEffectMachine(deletion, init, async (_, report) => {
    try {
      await onDelete();
      report({ type: "succeeded" });
    } catch (error) {
      report({ type: "failed", message: String(error) });
    }
  });

  if (state.phase === "idle")
    return <button type="button" onClick={() => send({ type: "start", name })}>Delete</button>;
  if (state.phase === "running") return <p role="status">Deleting…</p>;
  if (state.phase === "done") return <p role="status">Deleted</p>;

  const cancel = <button type="button" onClick={() => send({ type: "cancel" })}>Cancel</button>;
  if (state.phase === "error") return (
    <div>
      <p role="alert">{state.message}</p>
      <button type="button" onClick={() => send({ type: "retry" })}>Retry</button>
      {cancel}
    </div>
  );

  return (
    <form onSubmit={e => { e.preventDefault(); send({ type: "confirm" }); }}>
      <label>
        Type {state.name} to delete
        <input value={state.typed} onChange={e => send({ type: "type", value: e.target.value })} />
      </label>
      <button type="submit" disabled={!canConfirm(state)}>Confirm</button>
      {cancel}
    </form>
  );
}
```

Render one instance per project, keyed by its stable ID if the target can change. The hook updates the machine before it invokes the runner. A second submit in the same handler sees the updated machine even before React renders.

This guard covers one mounted machine. For destructive operations, the server still needs to handle retries and requests from other tabs safely.

### 3. Test the behaviour

Import `replayEffects` from `statefold` and `deletion` and `init` from `./delete` to run the opening example with your test runner. The [regression suite](test/delete.test.ts) also checks the actual hook with two confirmations in one React update.

| Events after entering the correct name | Final phase | Delete requests |
| --- | --- | ---: |
| Cancel → Confirm | idle | 0 |
| Confirm → Confirm → Cancel | running | 1 |
| Confirm → Failed → Confirm | error | 1 |
| Confirm → Failed → Retry → Retry → Succeeded | done | 2 |

For a form that saves data and displays a toast, see the [save reducer](test/save.ts) and [effect order tests](test/core.test.ts).

## Choose the smallest tool that fits

- **Independent values** such as a toggle or a search field are easy to keep in `useState`.
- **Plain transitions** work well with React’s `useReducer`. Choose [`useMachine`](test/react.test.tsx) when a handler needs the next state immediately. Test a plain reducer with `replay`.
- **Work triggered by a transition** fits `useEffectMachine`. Test the requests with `replayEffects`. If several requests can overlap, put request IDs in the events and check them in the reducer.
- **Shared or embedded UI** can use `createStore` or `createEffectStore`. Subscribe from React with `useStore`, or from a web component, Vue, Svelte or Node with `store.subscribe`.
- **Nested or parallel states** are a good reason to consider [XState](https://stately.ai/docs). Keep server caching and refetching in your query library.

## Beyond React

The same reducer can drive a CLI or a server process. For example, an agent loop can request a tool call, wait for approval and record the outcome as an event. Replay those events to check which calls it would request without running the tools again.

```ts
import { createEffectStore } from "statefold";
import { deletion, init } from "./delete";

const store = createEffectStore(deletion, init(), effect => console.log(effect));
const unsubscribe = store.subscribe(state => console.log(state.phase));
store.send({ type: "start", name: "Acme" });
unsubscribe();
```

## API

### `statefold`

| Export | What it is |
|---|---|
| `Reducer<S, E>` | `(state: S, event: E) => S` |
| `EffectReducer<S, E, F>` | `(state: S, event: E) => Step<S, F>` |
| `Step<S, F>` | `{ state: S; effects: readonly F[] }` |
| `Send<S, E>` | `(event: E) => S` |
| `RunEffect<S, E, F>` | `(effect: F, send: Send<S, E>) => void` |
| `replay(reducer, initial, events)` | Folds the events and returns the final state. |
| `replayEffects(reducer, initial, events)` | Returns `{ state, effects }`, with every effect asked for, in order. Runs none. |
| `createStore(reducer, initial)` | Returns `{ getState, send, subscribe }`. Listeners fire only when the state changes. |
| `createEffectStore(reducer, initial, run)` | The same, and hands each effect to `run` after the state is committed. |

### `statefold/react`

| Export | What it is |
|---|---|
| `useMachine(reducer, init)` | `[state, send]` for a plain reducer. `init` is a function that returns the first state. |
| `useEffectMachine(reducer, init, run)` | `[state, send]` for an effect reducer. `send` keeps one identity; the latest `run` is always used. |
| `useStore(store)` | `[state, send]` for a store created outside the component. |

React 18 or later. The test suite runs on React 19.

## Source and licence

Read the [core](src/index.ts) and [React hooks](src/react.ts). The reducer pattern comes from Elm and Redux. Your application rules stay in ordinary functions that you can keep even if you remove the library.

[MIT](LICENSE)
