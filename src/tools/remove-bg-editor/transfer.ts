export type EditorTransfer = { source: File; result: Blob };

let pending: EditorTransfer | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

export function openEditor(transfer: EditorTransfer) {
  clearTimeout(expiry);
  pending = transfer;
  expiry = setTimeout(() => { pending = undefined; }, 60_000);
  location.hash = '/tools/remove-bg-editor';
}

export function claimEditorTransfer() {
  clearTimeout(expiry);
  const transfer = pending;
  pending = undefined;
  return transfer;
}
