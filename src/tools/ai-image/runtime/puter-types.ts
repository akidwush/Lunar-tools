export type PuterInput = string | Blob;

export interface PuterImageOptions {
  model: string;
  ratio: { w: number; h: number };
  quality?: string;
  output_megapixels?: string;
  generation_mode?: string;
  providerOptions?: { imageSize: 'optimize_for_speed' | 'optimize_for_quality' };
  input_images?: readonly PuterInput[];
  puter_output_path?: string;
}

export interface PuterVideoOptions {
  model: string;
  seconds: number;
  size?: string;
  input_reference?: Blob;
  puter_output_path: string;
}

export interface PuterSdk {
  ai: {
    txt2img(prompt: string, options: PuterImageOptions | true): Promise<unknown>;
    txt2vid?(prompt: string, options: PuterVideoOptions): Promise<unknown>;
  };
  auth: {
    isSignedIn(): boolean;
    signIn(options?: { request_auth: boolean }): Promise<unknown>;
    getUser(): Promise<unknown>;
    getMonthlyUsage?(): Promise<unknown>;
  };
  drivers?: { call(interfaceName: string, method: string, args: Record<string, never>): Promise<unknown> };
  fs?: {
    read(path: string, options?: { offset: number; byte_count: number }): Promise<unknown>;
    stat?(path: string, options: { returnSize: true }): Promise<unknown>;
    delete(path: string, options?: { recursive: false }): Promise<unknown>;
  };
  net?: { fetch(url: string, init: { signal: AbortSignal; redirect: 'error' }): Promise<unknown> };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function record(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

export function bounded<T>(task: Promise<T>, timeout: number, reason: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(reason)), timeout);
    void task.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}
