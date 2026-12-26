import { useState } from 'react';
import { Studio, Copy } from '../shared/Local';
import { generate } from './engine';
export default function Password() {
  const [size, length] = useState(14),
    [password, set] = useState(''),
    [error, fail] = useState(false);
  return (
    <Studio title="Password Generator">
      <label>
        Panjang {size}
        <input
          type="range"
          min="8"
          max="32"
          value={size}
          onChange={(e) => {
            length(+e.target.value);
            set('');
          }}
        />
      </label>
      <button
        className="primary"
        onClick={() => {
          try {
            set(generate(size));
            fail(false);
          } catch {
            set('');
            fail(true);
          }
        }}
      >
        Buat kata sandi
      </button>
      {password && (
        <>
          <output>{password}</output>
          <Copy value={password} />
        </>
      )}
      {error && <p role="alert">Generator acak aman tidak tersedia.</p>}
    </Studio>
  );
}
