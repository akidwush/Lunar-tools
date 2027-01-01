import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import './lunar-controls.css';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange'> & {
  value?: string; defaultValue?: string; onValueChange?: (value: string) => void;
};
const format = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
function valid(value: string) {
  if (!value) return true;
  if (!format.test(value)) return false;
  const date = new Date(value + ':00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 16) === value;
}

export function LunarDateTime({ value, defaultValue, onValueChange, ...props }: Props) {
  const [draft, setDraft] = useState(value ?? defaultValue ?? '');
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    setDraft(value ?? defaultValue ?? '');
    input.current?.setCustomValidity('');
  }, [value, defaultValue]);
  const problem = !valid(draft) || (submitted && props.required && !draft);
  const hint = 'Gunakan tanggal dan jam yang valid dalam format YYYY-MM-DDTHH:mm.';
  return <><input {...props} ref={input} className="lunar-datetime" type="text" value={draft} maxLength={16}
    placeholder="YYYY-MM-DDTHH:mm" autoCapitalize="characters" autoComplete="off" spellCheck={false}
    aria-invalid={problem || undefined} aria-describedby={problem ? hintId : props['aria-describedby']}
    onInvalid={event => {
      event.preventDefault();
      setSubmitted(true);
      event.currentTarget.focus();
    }} onChange={event => {
      const next = event.target.value.replace(' ', 'T');
      setDraft(next);
      const ok = valid(next);
      event.currentTarget.setCustomValidity(ok ? '' : hint);
      if (ok) onValueChange?.(next);
    }}/>{problem && <span id={hintId}>{hint}</span>}</>;
}
