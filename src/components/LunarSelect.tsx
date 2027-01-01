import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import './lunar-controls.css';

type ChoiceProps = { value?: string | number; disabled?: boolean; children?: ReactNode };
type Choice = { value: string; label: string; content: ReactNode; disabled: boolean };
type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'defaultValue' | 'onChange' | 'children' | 'type'> & {
  value?: string | number;
  defaultValue?: string | number;
  name?: string;
  required?: boolean;
  readOnly?: boolean;
  children?: ReactNode;
  onValueChange?: (value: string) => void;
};

export function LunarOption(_props: ChoiceProps) { return null; }

function textContent(value: ReactNode): string {
  return Children.toArray(value).map(child => {
    if (typeof child === 'string' || typeof child === 'number') return String(child);
    return isValidElement<{ children?: ReactNode }>(child) ? textContent(child.props.children) : '';
  }).join('');
}

function readChoices(children: ReactNode): Choice[] {
  const choices: Choice[] = [];
  Children.forEach(children, child => {
    if (!isValidElement<ChoiceProps>(child)) return;
    if (child.type !== LunarOption) { choices.push(...readChoices(child.props.children)); return; }
    const label = textContent(child.props.children).trim();
    choices.push({ value: String(child.props.value ?? label), label, content: child.props.children, disabled: !!child.props.disabled });
  });
  return choices;
}

function controlLabel(button: HTMLButtonElement) {
  const explicit = button.getAttribute('aria-label');
  if (explicit) return explicit;
  const label = button.labels?.[0]?.cloneNode(true);
  if (label instanceof HTMLElement) {
    label.querySelector('[data-lunar-select]')?.remove();
    const name = label.textContent?.trim();
    if (name) return name;
  }
  return 'Pilih opsi';
}

export function LunarSelect({ value, defaultValue, name, required, disabled, readOnly, children, onValueChange, className, ...props }: Props) {
  const uid = useId();
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('Pilih opsi');
  const [active, setActive] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const keys = useRef({ value: '', at: 0 });
  const choices = readChoices(children);
  const picked = choices.findIndex(option => option.value === String(value ?? own));
  const selected = picked < 0 ? choices.findIndex(option => !option.disabled) : picked;
  const selectedValue = choices[selected]?.value ?? '';
  const unavailable = disabled || readOnly || !choices.some(choice => !choice.disabled);

  useEffect(() => {
    const form = button.current?.form;
    if (value !== undefined || !form) return;
    const reset = () => { setOwn(defaultValue); setInvalid(false); };
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue, value]);

  function close(restore = true) {
    dialog.current?.close();
    setOpen(false);
    if (restore) button.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    const panel = dialog.current;
    const trigger = button.current;
    if (!open || !panel || !trigger) return;
    function position() {
      if (!panel || !trigger) return;
      const anchor = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - anchor.bottom - 16;
      const spaceAbove = anchor.top - 16;
      const above = spaceBelow < 260 && spaceAbove > spaceBelow;
      const available = above ? spaceAbove : spaceBelow;
      const width = Math.max(220, Math.min(420, anchor.width));
      panel.style.setProperty('--picker-width', Math.min(width, window.innerWidth - 24) + 'px');
      panel.style.setProperty('--picker-left', Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12)) + 'px');
      panel.style.setProperty('--picker-edge', (above ? window.innerHeight - anchor.top + 6 : anchor.bottom + 6) + 'px');
      panel.style.setProperty('--picker-height', Math.min(440, Math.max(120, available)) + 'px');
      panel.dataset.above = String(above);
    }
    position();
    if (!panel.open) panel.showModal();
    list.current?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (panel.open) panel.close();
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[data-highlighted="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function show(index = selected) {
    if (unavailable || button.current?.matches(':disabled')) return;
    if (button.current) setLabel(controlLabel(button.current));
    keys.current = { value: '', at: 0 };
    setActive(index >= 0 && !choices[index]?.disabled ? index : choices.findIndex(choice => !choice.disabled));
    setOpen(true);
  }

  function choose(index: number) {
    const option = choices[index];
    if (!option || option.disabled || unavailable) return;
    close();
    setInvalid(false);
    if (value === undefined) setOwn(option.value);
    if (option.value !== selectedValue) onValueChange?.(option.value);
  }

  function next(from: number, step: number) {
    for (let offset = 1; offset <= choices.length; offset++) {
      const index = (from + choices.length + offset * step) % choices.length;
      if (!choices[index].disabled) return index;
    }
    return from;
  }

  function typeAhead(key: string, from: number) {
    const now = Date.now();
    const buffer = (now - keys.current.at <= 650 ? keys.current.value : '') + key.toLocaleLowerCase('id');
    keys.current = { value: buffer, at: now };
    const prefix = [...buffer].every(letter => letter === buffer[0]) ? buffer[0] : buffer;
    const start = prefix.length === 1 ? next(from, 1) : from;
    for (let offset = 0; offset < choices.length; offset++) {
      const index = (start + offset + choices.length) % choices.length;
      if (!choices[index].disabled && choices[index].label.toLocaleLowerCase('id').startsWith(prefix)) return index;
    }
    return from;
  }

  function onListKey(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event;
    if (key === 'Enter' || key === ' ') { event.preventDefault(); choose(active); }
    else if (key === 'Home' || key === 'End' || key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      setActive(key === 'Home' ? next(-1, 1) : key === 'End' ? next(0, -1) : next(active, key === 'ArrowDown' ? 1 : -1));
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setActive(typeAhead(key, active));
    }
  }

  return <>
    <button {...props} ref={button} type="button" role="combobox" data-lunar-select value={selectedValue}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? uid + '-list' : undefined}
      aria-required={required} aria-invalid={invalid || undefined} disabled={unavailable}
      className={['lunar-select-trigger', className].filter(Boolean).join(' ')}
      onClick={() => show()} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); show();
        } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault(); show(typeAhead(event.key, selected));
        }
      }}>
      <span>{choices[selected]?.content ?? 'Tidak ada pilihan'}</span><ChevronDown size={16} aria-hidden="true"/>
    </button>
    {(name || required) && <select name={name} form={props.form} className="lunar-form-bridge" hidden aria-hidden="true" tabIndex={-1}
      value={selectedValue} disabled={disabled} required={required} onChange={() => {}}
      onInvalid={event => { event.preventDefault(); setInvalid(true); show(); }}>
      <option value=""> </option>
      {choices.filter(choice => choice.value !== '').map((choice, index) =>
        <option key={index} value={choice.value} disabled={choice.disabled}>{choice.label}</option>)}
    </select>}
    {invalid && <span role="alert" className="lunar-select-invalid">Pilih opsi untuk melanjutkan.</span>}
    {open && createPortal(<dialog ref={dialog} className="lunar-picker" aria-labelledby={uid + '-title'}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); } }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="lunar-picker-body">
        <div className="lunar-picker-heading"><h2 id={uid + '-title'}>{label}</h2>
          <button type="button" aria-label="Tutup pilihan" onClick={() => close()}><X size={19} aria-hidden="true"/></button>
        </div>
        <div ref={list} id={uid + '-list'} role="listbox" aria-labelledby={uid + '-title'} tabIndex={0}
          aria-activedescendant={active >= 0 ? uid + '-' + active : undefined} onKeyDown={onListKey}>
          {choices.map((choice, index) => <div key={index} id={uid + '-' + index} role="option"
            aria-selected={index === selected} aria-disabled={choice.disabled || undefined}
            data-value={choice.value} data-highlighted={active === index} onClick={() => choose(index)}>
            <span>{choice.content}</span>{index === selected && <Check size={18} aria-hidden="true"/>}
          </div>)}
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
