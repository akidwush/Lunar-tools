import { useState, useRef, useEffect } from 'react';
import { Studio, Copy } from '../shared/Local';
import { convert } from './engine';
export default function Morse() {
  const [text, set] = useState(''),
    [decode, mode] = useState(false),
    [speed, rate] = useState(3),
    [playing, play] = useState(false),
    [error, fail] = useState(false);
  const result = convert(text, decode);
  const audio = useRef<AudioContext | null>(null);
  function stop() {
    const ctx = audio.current;
    audio.current = null;
    void ctx?.close();
    play(false);
  }
  useEffect(
    () => () => {
      void audio.current?.close();
      audio.current = null;
    },
    [],
  );
  function start() {
    try {
      const ctx = new AudioContext();
      audio.current = ctx;
      fail(false);
      const dot = 0.22 - (speed - 1) * 0.04,
        dash = dot * 3;
      let time = ctx.currentTime;
      let last: OscillatorNode | undefined;
      for (const char of result) {
        if (char === '.' || char === '-') {
          const osc = ctx.createOscillator(),
            gain = ctx.createGain(),
            dur = char === '.' ? dot : dash;
          osc.frequency.setValueAtTime(620, time);
          osc.connect(gain);
          gain.connect(ctx.destination);
          gain.gain.setValueAtTime(0, time);
          gain.gain.linearRampToValueAtTime(0.18, time + 0.01);
          gain.gain.setValueAtTime(0.18, time + dur - 0.01);
          gain.gain.linearRampToValueAtTime(0, time + dur);
          osc.start(time);
          osc.stop(time + dur + 0.02);
          last = osc;
          time += dur + dot;
        } else if (char === ' ') time += dash;
        else if (char === '/') time += dot * 7;
      }
      if (last) {
        play(true);
        last.onended = () => {
          if (audio.current === ctx) stop();
        };
      } else stop();
    } catch {
      stop();
      fail(true);
    }
  }
  return (
    <Studio title="Morse Code">
      <div className="pair">
        {['Teks ke Morse', 'Morse ke teks'].map((t, i) => (
          <button
            key={t}
            aria-pressed={decode === !!i}
            className={decode === !!i ? 'primary' : ''}
            onClick={() => {
              stop();
              mode(!!i);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <label>
        {decode ? 'Kode Morse' : 'Teks'}
        <textarea
          rows={3}
          maxLength={2000}
          value={text}
          onChange={(e) => {
            stop();
            set(e.target.value);
          }}
        />
      </label>
      {result && (
        <>
          <output>{result}</output>
          <div className="pair">
            <button
              onClick={() => {
                stop();
                set('');
              }}
            >
              Hapus
            </button>
            <Copy value={result} />
          </div>
          {!decode && (
            <>
              <label>
                Kecepatan {speed}
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={speed}
                  onChange={(e) => {
                    stop();
                    rate(+e.target.value);
                  }}
                />
              </label>
              <button onClick={playing ? stop : start}>{playing ? 'Hentikan' : 'Putar suara'}</button>
            </>
          )}
        </>
      )}
      {error && <p role="alert">Audio tidak tersedia.</p>}
    </Studio>
  );
}
