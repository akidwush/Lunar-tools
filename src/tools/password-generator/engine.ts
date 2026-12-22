export function generate(length: number) {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('SECURE_RANDOM_UNAVAILABLE');
  }
  const size = Math.max(8, Math.min(128, Math.floor(length) || 14));
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()';
  const unbiasedLimit = 256 - (256 % alphabet.length);
  let output = '';
  while (output.length < size) {
    const bytes = new Uint8Array(Math.min(64, (size - output.length) * 2));
    cryptoApi.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= unbiasedLimit) continue;
      output += alphabet[byte % alphabet.length];
      if (output.length === size) break;
    }
  }
  return output;
}
