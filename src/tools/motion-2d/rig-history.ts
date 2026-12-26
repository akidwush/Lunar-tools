import type { Rig } from './types.ts';

type State = { past: Rig[]; rig?: Rig; future: Rig[]; group?: string };
type Action =
  | { type: 'load-project'; rig: Rig }
  | { type: 'edit'; change: (rig: Rig) => Rig; group?: string }
  | { type: 'undo' | 'redo' | 'end-edit' };

export const emptyHistory: State = { past: [], future: [] };

export function rigHistory(state: State, action: Action): State {
  if (action.type === 'load-project') return { ...emptyHistory, rig: action.rig };
  if (action.type === 'end-edit') return state.group ? { ...state, group: undefined } : state;
  const { rig, past, future } = state;
  if (!rig) return state;
  if (action.type === 'undo') {
    return past.length ? { rig: past.at(-1), past: past.slice(0, -1), future: [...future, rig] } : state;
  }
  if (action.type === 'redo') {
    return future.length ? { rig: future.at(-1), past: [...past, rig], future: future.slice(0, -1) } : state;
  }
  if (action.type !== 'edit') return state;
  const next = action.change(rig);
  if (next === rig) return state;
  const sameGesture = action.group !== undefined && state.group === action.group;
  return { rig: next, past: sameGesture ? past : [...past, rig].slice(-50), future: [], group: action.group };
}
