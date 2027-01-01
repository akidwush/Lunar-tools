import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import './lunar-controls.css';

const valid = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
const channels = ['Merah', 'Hijau', 'Biru'] as const;
const rgb = (value: string) => [1, 3, 5].map(offset => Number.parseInt(value.slice(offset, offset + 2), 16));

export function LunarColor({ name, value, defaultValue = '#000000', disabled, onValueChange }: {
  name?: string; value?: string; defaultValue?: string; disabled?: boolean; onValueChange?: (value: string) => void;
}) {
  const [own, setOwn] = useState(defaultValue);
  const [draft, setDraft] = useState<string>();
  const raw = value ?? own;
  const selected = valid(raw) ? raw : '#000000';
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const form = trigger.current?.form;
    if (!form || value !== undefined) return;
    const reset = () => setOwn(defaultValue);
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue, value]);

  const open = draft !== undefined;
  useLayoutEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  function close() {
    dialog.current?.close();
    setDraft(undefined);
    trigger.current?.focus({ preventScroll: true });
  }

  function apply() {
    if (!draft || !valid(draft) || disabled) return;
    const next = draft.toLowerCase();
    if (value === undefined) setOwn(next);
    if (next !== selected) onValueChange?.(next);
    close();
  }

  const preview = draft && valid(draft) ? draft : selected;
  const values = rgb(preview);
  return <>
    <button type="button" ref={trigger} className="lunar-select-trigger" data-lunar-color
      aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => setDraft(selected)}>
      <span className="lunar-color-value"><span data-lunar-color-swatch aria-hidden="true" style={{ backgroundColor: selected }}/>{selected}</span>
      <ChevronDown size={16} aria-hidden="true"/>
    </button>
    {name && <input type="hidden" name={name} value={selected} disabled={disabled}/>}
    {open && createPortal(<dialog ref={dialog} className="lunar-picker lunar-color-picker" aria-label="Pilih warna"
      onChange={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="lunar-picker-body">
        <div className="lunar-picker-heading"><h2>Pilih warna</h2>
          <button type="button" aria-label="Tutup pilihan warna" onClick={close}><X size={19} aria-hidden="true"/></button>
        </div>
        <div className="lunar-color-fields">
          <label>HEX <input aria-label="Kode HEX" type="text" spellCheck={false} maxLength={7}
            value={draft} onChange={event => setDraft(event.target.value)}/></label>
          {channels.map((channel, index) => <label key={channel}>{channel}
            <input type="range" min="0" max="255" value={values[index]} onChange={event => {
              const next = [...values];
              next[index] = Number(event.target.value);
              setDraft('#' + next.map(part => part.toString(16).padStart(2, '0')).join(''));
            }}/>
          </label>)}
          <div data-lunar-color-swatch aria-label="Pratinjau warna" style={{ backgroundColor: preview }}/>
          <button type="button" className="lunar-picker-primary" disabled={!valid(draft)} onClick={apply}>Pilih warna</button>
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
