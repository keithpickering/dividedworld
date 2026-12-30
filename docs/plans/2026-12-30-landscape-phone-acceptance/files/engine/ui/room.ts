/** Stub for the acceptance tests. The build writes this module. */
export function roomNarrow(_r: { readonly side: boolean; readonly window: boolean; readonly room: number; readonly textSize: number }): boolean {
  return false;
}

export function watchRoom(_doc?: Document): () => void {
  return () => {};
}
