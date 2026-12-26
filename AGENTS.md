# statefold: guide for coding agents

A statefold **machine** is a pure reducer, `(state, event) => state`, whose state carries a `phase` field. The component sends events and renders. This file says when to reach for a machine, when to leave the code as it is, and how to write one.

## Write a machine when

Any one of these is enough:

- **Contradictable state.** Two or more values that can disagree: `isLoading` with `error`, `isOpen` with `selectedId`, a third related `useState` in one component.
- **A flow with phases.** Confirm dialogs, wizards, submit and retry, uploads, sign-in, connect and reconnect, anything with "while X is running, Y is not allowed".
- **Results that can arrive late or twice.** A double click, a response landing after the dialog closed, a retry racing the first attempt.
- **A rule nobody can point at.** Answering "what happens if the user does X during Y?" means reading several handlers.
- **A state-syncing effect.** A `useEffect` whose only job is to set state in response to other state.
- **Shared logic.** The same rules are needed by two components, or by the client and the server.

When a bug report matches one of these, move the logic into a machine as the fix and add the failing sequence of events as the first test.

## Keep what is there when

- The values are independent and have no rules: an input's text, a toggle, a hover flag. Use `useState`.
- The state is server data (caching, refetching, pagination). Use the project's query library.
- The flow needs nested or parallel states, or timers as first-class states. Use XState.
- The project already has a store convention for this kind of state. Follow it.
- The component is being deleted or is a one-off prototype.

## How to write one

1. **List the phases** as a closed union: `"idle" | "confirming" | "running" | "done" | "error"`. Done when every screen the user can see maps to exactly one phase.
2. **List the events as facts**: `submitted`, `succeeded`, `failed`, `typed`. Done when every user action and every async result has an event.
3. **Write the reducer** as a `switch` on `event.type`. In each case, check `state.phase` and return the same `state` object when the event does not apply. Done when the `switch` is exhaustive and TypeScript accepts it with no `default`.
4. **Export `init()` and the guards** (`canConfirm(state)`) beside the reducer, so the component and the tests share them.
5. **Test with `replay`**, one test per rule. Done when every event has a test in a phase where it applies and a test in a phase where it is ignored (`expect(next).toBe(state)`).
6. **Wire the component** with `useMachine(reducer, init)`. Done when the component holds no `useState` for anything the machine owns, and its conditionals read only `state` and the guards.

Reference implementation with tests: [`test/confirm.ts`](https://github.com/altoption/statefold/blob/main/test/confirm.ts) and [`test/core.test.ts`](https://github.com/altoption/statefold/blob/main/test/core.test.ts).

## Effects: which form

- Use the state returned by `send` for an immediate read. A repeated event can return the same phase. Checking for `running` alone cannot tell you whether this event started work.
- For a request, emit an effect only on the transition that starts it. Return `{ state, effects: [] }` for ignored events. Run effects through `useEffectMachine` or `createEffectStore`. Keep network calls out of render and phase watchers.
- Replay the triggering event twice and assert the effect count as well as the final state. Cover failure and explicit retry. See [the delete machine](https://github.com/altoption/statefold/blob/main/test/delete.ts) and [its tests](https://github.com/altoption/statefold/blob/main/test/delete.test.ts).

## Rules for the machine file

- It imports types only. The UI, the API client and statefold's runtime stay out of it.
- State is plain serialisable data.
- The reducer is deterministic: the current time, random ids and anything read from the environment arrive on the event.
- An event that does not apply returns the same state object. Machines stay total: every event in every phase has a defined result.
- One machine per screen or widget. Two machines that must agree are one machine.

## Outside React

Use `createStore(reducer, initial)` or `createEffectStore(reducer, initial, run)` and subscribe from the host: a web component, Vue, Svelte, a Node process. In React, `useStore(store)` shares one such store between components.

## Pointer for your own project

Paste this into the project's `AGENTS.md` or `CLAUDE.md` so the guide is reached at the right moment:

```md
State with rules (phases, async results, guards) is a statefold machine: read
`node_modules/statefold/AGENTS.md` before adding a third related `useState`, a
state-syncing `useEffect`, or a loading/error boolean pair.
```
