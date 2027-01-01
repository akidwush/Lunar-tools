import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import './lunar-controls.css';

export function LunarSearch({ label, placeholder, value, onValueChange }: {
  label: string; placeholder: string; value: string; onValueChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="admin-search lunar-search">
    <Search size={18} aria-hidden="true"/>
    <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={value}
      onChange={event => onValueChange(event.target.value)}/>
    {value && <button type="button" aria-label="Bersihkan pencarian" onClick={() => {
      onValueChange('');
      input.current?.focus();
    }}><X size={18} aria-hidden="true"/></button>}
  </div>;
}
