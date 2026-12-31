import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../core/provider-errors.ts';
import { identity, remainingAllowance, type Account } from './puter-auth.ts';
import { loadPuterSdk } from './puter-sdk.ts';
import type { PuterSdk } from './puter-types.ts';

type Connection =
  | { state: 'loading-sdk' }
  | { state: 'error'; message: string; sdk?: PuterSdk }
  | { state: 'disconnected' | 'connecting'; sdk: PuterSdk }
  | { state: 'ready'; sdk: PuterSdk; account: Account };

export function usePuterAccount(onAccountChange: () => void, canSwitch: () => boolean) {
  const [connection, setConnection] = useState<Connection>({ state: 'loading-sdk' });
  const [reload, retry] = useState(0);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController>(null);
  const currentId = useRef<string | null>(null);
  const operation = useRef<symbol | null>(null);
  const callbacks = useRef({ onAccountChange, canSwitch });

  useEffect(() => { callbacks.current = { onAccountChange, canSwitch }; }, [onAccountChange, canSwitch]);

  async function refresh(sdk: PuterSdk, signal: AbortSignal) {
    const account = await identity(sdk);
    if (signal.aborted) return;
    const id = account?.id ?? null;
    if (currentId.current !== null && currentId.current !== id) callbacks.current.onAccountChange();
    currentId.current = id;
    if (!account) {
      setConnection({ state: 'disconnected', sdk });
      return;
    }
    setConnection({ state: 'ready', sdk, account: { ...account, remaining: null } });
    void remainingAllowance(sdk).then(remaining => {
      if (!signal.aborted && currentId.current === id && sdk.auth.isSignedIn() === true) {
        setConnection(previous => previous.state === 'ready' && previous.account.id === id
          ? { ...previous, account: { ...account, remaining } } : previous);
      }
    });
  }

  useEffect(() => {
    const scope = new AbortController();
    controller.current = scope;
    let sdk: PuterSdk | undefined;
    function inspect(initial = false) {
      if ((!initial && !callbacks.current.canSwitch()) || !sdk || operation.current) return;
      const activeSdk = sdk;
      const token = Symbol();
      operation.current = token;
      void refresh(sdk, scope.signal).catch(error => {
        if (!scope.signal.aborted) setConnection({ state: 'error', sdk: activeSdk, message: errorMessage(error) });
      }).finally(() => {
        if (operation.current === token) operation.current = null;
      });
    }
    function onFocus() { if (!document.hidden) inspect(); }
    void loadPuterSdk().then(loaded => {
      if (scope.signal.aborted) return;
      sdk = loaded;
      inspect(true);
    }).catch(error => {
      if (!scope.signal.aborted) setConnection({ state: 'error', message: errorMessage(error) });
    });
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      scope.abort();
      operation.current = null;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [reload]);

  function connect() {
    if (connection.state === 'loading-sdk' || connection.state === 'connecting' || operation.current || !callbacks.current.canSwitch()) return;
    const sdk = connection.sdk;
    const signal = controller.current?.signal;
    if (!sdk || !signal || signal.aborted) return;
    const prior = connection;
    const token = Symbol();
    operation.current = token;
    setMessage('');
    setConnection({ state: 'connecting', sdk });
    // signIn must be invoked synchronously from the user's click (mobile popup policy).
    void (async () => {
      try {
        await sdk.auth.signIn(prior.state === 'ready' ? { request_auth: true } : undefined);
        await refresh(sdk, signal);
      } catch (error) {
        if (signal.aborted) return;
        setMessage(errorMessage(error));
        setConnection(prior);
      } finally {
        if (operation.current === token) operation.current = null;
      }
    })();
  }

  function retryConnection() {
    setMessage('');
    setConnection({ state: 'loading-sdk' });
    retry(n => n + 1);
  }

  function refreshUsage() {
    if (connection.state !== 'ready') return;
    const { sdk, account } = connection;
    const signal = controller.current?.signal;
    void remainingAllowance(sdk).then(remaining => {
      if (signal?.aborted) return;
      setConnection(current => current.state === 'ready' && current.account.id === account.id
        ? { ...current, account: { ...current.account, remaining } } : current);
    });
  }

  return { connection, message, connect, retryConnection, refreshUsage };
}
