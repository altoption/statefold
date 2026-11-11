# statefold

State machines as plain reducers. A screen's logic is one pure function, `(state, event) => state`. Components send events and render the state. Side effects are returned as data and run at the edge.

- **328 bytes** for the core and **332 bytes** for the React hooks (minified and gzipped), with no dependencies.
- Works with TypeScript or plain JavaScript, ESM or CommonJS, in the browser or in Node.
- React hooks are optional. The core runs anywhere: web components, Vue, Svelte, a server.

```sh
npm install statefold
```

## The problem

UI logic tends to spread out. A confirm dialog ends up as five `useState` calls, three handlers and a `useEffect`, and the rules live in the gaps between them: can you cancel while the request is running? What does a second click do? Does the error clear when the user types again?

Those rules are hard to see and harder to test, because the only way to exercise them is to render the component and click.

statefold puts every rule in one function, so each one is a line you can read and a test that runs in a millisecond.

## Thirty seconds

**1. Write the machine.** It is a plain function. It imports nothing.

```ts
// confirm.ts
export type ConfirmState = {
  phase: "idle" | "confirming" | "running" | "done" | "error";
  requireText: string | null;
  typed: string;
  error: string | null;
};

export type ConfirmEvent =
  | { type: "start"; requireText?: string }
  | { type: "type"; value: string }
  | { type: "cancel" }
  | { type: "confirm" }
  | { type: "succeeded" }
  | { type: "failed"; message: string };

export const confirmInit = (): ConfirmState => ({ phase: "idle", requireText: null, typed: "", error: null });

export const canConfirm = (s: ConfirmState) =>
  s.phase === "confirming" && (s.requireText === null || s.typed.trim() === s.requireText);

export function confirm(state: ConfirmState, event: ConfirmEvent): ConfirmState {
  switch (event.type) {
    case "start":
      return state.phase === "running" ? state : { ...confirmInit(), phase: "confirming", requireText: event.requireText ?? null };
    case "type":
      return state.phase === "confirming" || state.phase === "error"
        ? { ...state, phase: "confirming", typed: event.value, error: null }
        : state;
    case "cancel":
      return state.phase === "running" ? state : confirmInit(); // cannot cancel mid-request
    case "confirm":
      return canConfirm(state) ? { ...state, phase: "running" } : state;
    case "succeeded":
      return state.phase === "running" ? { ...state, phase: "done" } : state;
    case "failed":
      return state.phase === "running" ? { ...state, phase: "error", error: event.message } : state;
  }
}
```

**2. Use it.** The component has no logic left in it.

```tsx
import { useMachine } from "statefold/react";
import { canConfirm, confirm, confirmInit } from "./confirm";

function DeleteButton({ name, onDelete }: { name: string; onDelete: () => Promise<void> }) {
  const [state, send] = useMachine(confirm, confirmInit);

  async function run() {
    if (send({ type: "confirm" }).phase !== "running") return; // send returns the next state
    try {
      await onDelete();
      send({ type: "succeeded" });
    } catch (e) {
      send({ type: "failed", message: String(e) });
    }
  }

  if (state.phase === "idle") return <button onClick={() => send({ type: "start", requireText: name })}>Delete</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(); }}>
      <input value={state.typed} onChange={(e) => send({ type: "type", value: e.target.value })} />
      <button disabled={!canConfirm(state)}>Confirm</button>
      <button type="button" onClick={() => send({ type: "cancel" })}>Cancel</button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
}
```

**3. Test it.** No rendering, no DOM, no mocks.

```ts
import { replay } from "statefold";

it("cannot be cancelled while the request is running", () => {
  const running = replay(confirm, confirmInit(), [{ type: "start" }, { type: "confirm" }]);
  expect(confirm(running, { type: "cancel" })).toBe(running);
});
```

## Why this is worth a dependency

**The rules are in one place.** Every transition is a `case`. A reviewer can read the whole behaviour of a screen top to bottom, and "what happens if they click twice?" has an answer you can point at.

**Events that do not apply are ignored, by returning the same state.** That removes a class of bugs (double submits, a late response landing on a closed dialog) without any flags. It also means no re-render, because the state object did not change.

**Tests run without a browser.** A machine test is a list of events and an assertion. The suite for a screen runs in milliseconds, so edge cases get written down instead of skipped.

**`send` returns the next state.** React's `dispatch` returns nothing, so a handler cannot send an event and then act on the result. Here it can: `if (send({ type: "confirm" }).phase !== "running") return;`. Two sends in one handler both apply, in order.

**Effects are data.** A machine can say "save this" without calling `fetch` (see below). You test what the machine asked for, and you swap how it is done.

**Nothing to learn, and nothing to be locked into.** There is no DSL, no config object, no provider, no store to register with. The machine files never import statefold. If you remove the package, your logic and its tests are untouched; you would rewrite one 15-line hook.

## Effects as data

When a transition needs the outside world, return a description of the work next to the new state.

```ts
import type { Step } from "statefold";

type SaveState = { phase: "editing" | "saving" | "saved" | "error"; value: string; error: string | null };
type SaveEvent = { type: "edit"; value: string } | { type: "submit" } | { type: "saved" } | { type: "failed"; message: string };
type SaveEffect = { type: "save"; value: string } | { type: "toast"; text: string };

const only = (state: SaveState): Step<SaveState, SaveEffect> => ({ state, effects: [] });

export function save(state: SaveState, event: SaveEvent): Step<SaveState, SaveEffect> {
  switch (event.type) {
    case "edit":
      return state.phase === "saving" ? only(state) : only({ phase: "editing", value: event.value, error: null });
    case "submit":
      if (state.phase === "saving" || state.value.trim() === "") return only(state);
      return { state: { ...state, phase: "saving" }, effects: [{ type: "save", value: state.value }] };
    case "saved":
      return state.phase === "saving"
        ? { state: { ...state, phase: "saved" }, effects: [{ type: "toast", text: "Saved" }] }
        : only(state);
    case "failed":
      return state.phase === "saving" ? only({ ...state, phase: "error", error: event.message }) : only(state);
  }
}
```

The component supplies the runner, which is the only place that touches the network:

```tsx
import { useEffectMachine } from "statefold/react";

const [state, send] = useEffectMachine(save, saveInit, (effect, send) => {
  if (effect.type === "save") {
    api.save(effect.value).then(
      () => send({ type: "saved" }),
      (e) => send({ type: "failed", message: String(e) }),
    );
  }
  if (effect.type === "toast") toast(effect.text);
});
```

And the test asserts the request was asked for exactly once, with no mock of `api`:

```ts
import { replayEffects } from "statefold";

const { state, effects } = replayEffects(save, saveInit(), [
  { type: "edit", value: "hello" },
  { type: "submit" },
  { type: "submit" }, // double click
]);
expect(state.phase).toBe("saving");
expect(effects).toEqual([{ type: "save", value: "hello" }]);
```

Effects run inside `send`, which means in an event handler or a callback, never during render. They run after the new state is committed, in the order the machine listed them.

## Outside React

The core has a small store for anything that is not a React component: a web component, a Vue or Svelte app, a widget embedded in someone else's page, a Node process.

```js
import { createStore } from "statefold";

const store = createStore(confirm, confirmInit());
const unsubscribe = store.subscribe((state) => render(state));
store.send({ type: "start" });
store.getState();
```

`createEffectStore(reducer, initial, run)` is the same with an effect runner. In React, `useStore(store)` subscribes a component to a store that lives outside it, which is how two components share one machine.

## Where it fits

**Many screens.** Each machine is a file with no shared store, no provider and no registration. Screen forty does not touch screen thirty-nine. This library was extracted from an app that runs about thirty screens' logic this way, each with its own test file.

**Small, embedded UIs.** A widget, a micro-frontend or a web component cannot justify a state library. The core costs 328 bytes and does not care which framework hosts it.

**Logic shared between client and server.** A machine is a pure function, so the same file runs in Node. The effects variant suits long-running loops (call a model, run a tool, wait for approval): the loop decides, an adapter performs, and a recorded list of events replays the whole run.

**Code that people and AI assistants both edit.** A pure function with a table of tests is easy to change safely and easy to review.

## When to use something else

| You need | Use |
|---|---|
| A toggle, an input value, anything with no rules | `useState` |
| Reducer logic, and you never need the result of a dispatch or effects | React's `useReducer` |
| Nested or parallel states, timers and invoked actors as first-class concepts, a visual editor | [XState](https://stately.ai/docs) |
| One global app store with selectors, middleware and devtools | Redux Toolkit or Zustand |
| Server data: caching, refetching, pagination | TanStack Query |

statefold is deliberately not a statechart library. A machine here is a reducer plus the discipline of a `phase` field. If your flow needs hierarchy or parallel regions, that discipline stops being enough and XState is the right tool.

The idea is not new. It is the Elm architecture, and the reducer half of Redux, at the size of one component. statefold adds the three things that are tedious to hand-roll: a `send` that returns the next state, a tested rule for when effects run, and helpers that turn a list of events into a test.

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

## Conventions that make it work

- Give the state a `phase` field with a closed set of values. It replaces combinations of booleans, so states like "loading and failed" cannot be written.
- Name events after what happened (`submitted`, `failed`), not what should change (`setLoading`).
- Return the same state object for an event that does not apply. Never throw.
- Export an `init()` function and any guards (`canConfirm`) next to the reducer. Components and tests share them.
- Keep the machine file free of imports from your UI or your API client.

## For AI coding agents

[`AGENTS.md`](AGENTS.md) ships inside the package. It tells an agent when to write a machine, when to leave `useState` alone, and the steps for writing one. Add this line to your project's `AGENTS.md` or `CLAUDE.md` so the agent reads it at the right moment:

```md
State with rules (phases, async results, guards) is a statefold machine: read
`node_modules/statefold/AGENTS.md` before adding a third related `useState`, a
state-syncing `useEffect`, or a loading/error boolean pair.
```

## Or copy it

The whole core is one short file, [`src/index.ts`](src/index.ts), and the hooks are another, [`src/react.ts`](src/react.ts). If you would rather not add a dependency, copy them. The licence allows it.

## Licence

MIT
