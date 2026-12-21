import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Location } from '../router.tsx';
import { AddressField } from './AddressField.tsx';
import { RECENT_KEY } from './recent.ts';

const place: { value: Location } = { value: { path: '/b/general', query: new URLSearchParams('p=2'), hash: '', popped: false, state: null } };
const navigate = vi.fn();
vi.mock('../router.tsx', async (orig) => ({ ...(await orig<typeof import('../router.tsx')>()), useLocation: () => place.value, useNavigate: () => navigate }));

const refuse = vi.fn();
const view = () => render(<><AddressField onRefuse={refuse} /><button type="button">elsewhere</button></>);
const input = () => screen.getByRole('textbox', { name: 'Address' }) as HTMLInputElement;
const type = (value: string) => { fireEvent.focus(input()); fireEvent.change(input(), { target: { value } }); fireEvent.submit(input().closest('form')!); };

beforeEach(() => {
  navigate.mockClear(); refuse.mockClear();
  place.value = { path: '/b/general', query: new URLSearchParams('p=2'), hash: '', popped: false, state: null };
  const m = new Map<string, string>([[RECENT_KEY, JSON.stringify(['/t/1', '/b/x?q=1'])]]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  vi.stubGlobal('location', { protocol: 'https:', host: 'dw.example', pathname: '/', search: '' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the Address', () => {
  test('shows the full address and selects it on focus', () => {
    view();
    expect(input().value).toBe('https://dw.example/b/general?p=2');
    const select = vi.spyOn(input(), 'select');
    fireEvent.focus(input());
    expect(select).toHaveBeenCalled();
  });
  test('a navigation while focused does not overwrite the typing; blur shows the page again', () => {
    const r = view();
    fireEvent.focus(input()); fireEvent.change(input(), { target: { value: 'typing' } });
    place.value = { ...place.value, path: '/other' };
    r.rerender(<><AddressField onRefuse={refuse} /><button type="button">elsewhere</button></>);
    expect(input().value).toBe('typing');
    fireEvent.blur(input());
    expect(input().value).toBe('https://dw.example/other?p=2');
  });
  test('a typed path navigates', () => {
    view(); type('/t/9?x=1');
    expect(navigate).toHaveBeenCalledWith('/t/9?x=1');
  });
  test('a typed address on this host navigates to its path and query', () => {
    view(); type('https://dw.example/c/5?a=b#h');
    expect(navigate).toHaveBeenCalledWith('/c/5?a=b');
  });
  test.each([['https://other.example/x'], ['//evil.example/x'], ['javascript:alert(1)'], ['data:text/html,hi'], ['http://dw.example.evil.example/'], ['/.//evil.example/a'], ['/\\evil.example']])('%s is refused, the page is put back and the message goes up', (value) => {
    view(); type(value);
    expect(navigate).not.toHaveBeenCalled();
    expect(refuse).toHaveBeenCalledWith('dw.example');
    expect(input().value).toBe('https://dw.example/b/general?p=2');
  });
  test('the ▼ is a drawn triangle, not a character, so it is the same size on every device', () => {
    view();
    const drop = screen.getByRole('button', { name: 'Recent pages' });
    expect(drop.textContent).toBe('');
    expect(drop.querySelector('svg[aria-hidden="true"] path')).not.toBeNull();
  });
  test('the list opens, closes on Esc and opens a choice', () => {
    view();
    const drop = screen.getByRole('button', { name: 'Recent pages' });
    expect(drop.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(drop);
    expect(drop.getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('listbox');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['https://dw.example/t/1', 'https://dw.example/b/x?q=1']);
    fireEvent.keyDown(list, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(drop.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(drop);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('/b/x?q=1');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
  test('a choice returns focus to the Address', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Recent pages' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    expect(document.activeElement).toBe(input());
  });
  test('after a choice the focused field shows the chosen page, not the old one', () => {
    const r = view();
    fireEvent.click(screen.getByRole('button', { name: 'Recent pages' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    place.value = { path: '/t/1', query: new URLSearchParams(), hash: '', popped: false, state: null };
    r.rerender(<><AddressField onRefuse={refuse} /><button type="button">elsewhere</button></>);
    expect(document.activeElement).toBe(input());
    expect(input().value).toBe('https://dw.example/t/1');
  });
  test('an empty list holds one disabled option that Enter ignores', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Recent pages' }));
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]!.getAttribute('aria-disabled')).toBe('true');
    expect(options[0]!.textContent).toBe('No pages yet');
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    expect(navigate).not.toHaveBeenCalled();
  });
  test('a press outside closes it', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Recent pages' }));
    act(() => { fireEvent.pointerDown(screen.getByText('elsewhere')); });
    expect(screen.queryByRole('listbox')).toBeNull();
  });
  test('Up and Down on the list move the active option', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Recent pages' }));
    const list = screen.getByRole('listbox');
    const active = () => document.getElementById(list.getAttribute('aria-activedescendant')!)?.textContent;
    expect(active()).toBe('https://dw.example/t/1');
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(active()).toBe('https://dw.example/b/x?q=1');
    fireEvent.keyDown(list, { key: 'ArrowUp' });
    expect(active()).toBe('https://dw.example/t/1');
  });
});
