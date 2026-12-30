import { useState, type ComponentPropsWithoutRef } from 'react';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'type'>;

export function ToolFileInput({ onChange, ...inputProps }: Props) {
  const [selection, setSelection] = useState('');
  return <span className="tool-file">
    <input {...inputProps} type="file" onChange={event => {
      const input = event.currentTarget;
      onChange?.(event);
      const files = input.files;
      setSelection(files && files.length > 1 ? `${files.length} file` : files?.[0]?.name ?? '');
    }} />
    <span aria-hidden="true">Pilih file</span>
    {selection && <span className="tool-file-selection" aria-hidden="true">{selection}</span>}
  </span>;
}
