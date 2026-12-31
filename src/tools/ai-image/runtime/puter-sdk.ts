import type { PuterSdk } from './puter-types.ts';

export const PUTER_SDK_URL = 'https://js.puter.com/v2/';
export const SDK_TIMEOUT = 15_000;

function object(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

export function validSdk(value: unknown): value is PuterSdk {
  if (!object(value) || !('auth' in value) || !object(value.auth) || !('ai' in value) || !object(value.ai)) return false;
  const { auth, ai } = value;
  return 'isSignedIn' in auth && typeof auth.isSignedIn === 'function' &&
    'signIn' in auth && typeof auth.signIn === 'function' &&
    'getUser' in auth && typeof auth.getUser === 'function' &&
    'txt2img' in ai && typeof ai.txt2img === 'function';
}

type Script = Pick<HTMLScriptElement, 'src' | 'async' | 'dataset' | 'remove' | 'addEventListener' | 'removeEventListener'>;

export function createSdkLoader<S extends Script>(
  doc: { createElement(tag: 'script'): S; head: { append(script: S): void } },
  readSdk: () => unknown,
  timeout = SDK_TIMEOUT,
) {
  let pending: Promise<PuterSdk> | undefined;
  return function load(): Promise<PuterSdk> {
    if (pending) return pending;
    pending = new Promise<PuterSdk>((resolve, reject) => {
      const script = doc.createElement('script');
      script.src = PUTER_SDK_URL;
      script.async = true;
      script.dataset.lunarPuterSdk = 'true';
      const timer = setTimeout(() => finish('PUTER_SDK_TIMEOUT'), timeout);
      function finish(code?: string) {
        clearTimeout(timer);
        script.removeEventListener('load', loaded);
        script.removeEventListener('error', failed);
        const sdk = code ? null : readSdk();
        if (validSdk(sdk)) resolve(sdk);
        else {
          script.remove();
          reject(new Error(code ?? 'PUTER_SDK_INCOMPATIBLE'));
        }
      }
      function loaded() { finish(); }
      function failed() { finish('PUTER_SDK_LOAD_FAILED'); }
      script.addEventListener('load', loaded);
      script.addEventListener('error', failed);
      doc.head.append(script);
    }).catch(error => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}

let load: (() => Promise<PuterSdk>) | undefined;
export function loadPuterSdk() {
  load ??= createSdkLoader<HTMLScriptElement>(document, () => 'puter' in window ? window.puter : undefined);
  return load();
}
