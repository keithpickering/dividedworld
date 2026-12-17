export async function pick(flag: boolean): Promise<string> {
  const mod = await import('fake-wasm/enc.wasm?url');
  if (flag) return mod.default;
  return 'none';
}
