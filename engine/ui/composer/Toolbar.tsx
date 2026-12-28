/**
 * The formatting toolbar: one stop on the Tab order, with the arrow keys, Home and End moving along
 * it (the toolbar pattern), each button a real button with a name. Pressing one hands the tool to
 * the box, which wraps the selection. They change the words in the box and load nothing, so none clicks (`press="quiet"`).
 */
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Tool } from './text.ts';
import { BoardButton } from '../button/BoardButton.tsx';

interface Entry {
  readonly tool: Tool | 'quote' | 'someone';
  readonly name: string;
  readonly show: ReactNode;
}

const ENTRIES: readonly Entry[] = [
  { tool: 'bold', name: 'Bold', show: <b>B</b> },
  { tool: 'italic', name: 'Italic', show: <i>I</i> },
  { tool: 'underline', name: 'Underline', show: <u>U</u> },
  { tool: 'strike', name: 'Strikethrough', show: <s>S</s> },
  { tool: 'link', name: 'Link', show: 'Link' },
  { tool: 'image', name: 'Image', show: 'Image' },
  { tool: 'video', name: 'Video', show: 'Video' },
  { tool: 'spoiler', name: 'Spoiler', show: 'Spoiler' },
  { tool: 'someone', name: 'Quote someone…', show: 'Quote someone…' },
  { tool: 'quote', name: 'Quote the last post shown', show: 'Quote' },
  { tool: 'code', name: 'Code', show: 'Code' },
  { tool: 'list', name: 'List', show: 'List' },
];

export interface ToolbarProps {
  readonly onTool: (tool: Tool) => void;
  /** Absent where there is no post to quote (an edit): the tool is left out. */
  readonly onQuote?: (() => void) | undefined;
  /** Opens the Quote someone… dialog. */
  readonly onSomeone: () => void;
}

export function Toolbar({ onTool, onQuote, onSomeone }: ToolbarProps) {
  const entries = ENTRIES.filter((e) => e.tool !== 'quote' || onQuote);
  const [active, setActive] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const move = (to: number) => {
    const i = (to + entries.length) % entries.length;
    setActive(i);
    bar.current?.querySelectorAll<HTMLButtonElement>('button')[i]?.focus();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') move(active + 1);
    else if (e.key === 'ArrowLeft') move(active - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(entries.length - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div ref={bar} className="kb-toolbar" role="toolbar" aria-label="Formatting" onKeyDown={key}>
      {entries.map((e, i) => (
        <BoardButton
          key={e.tool}
          type="button"
          press="quiet"
          className="kb-toolbar-button"
          size="small"
          aria-label={e.name}
          tabIndex={i === active ? 0 : -1}
          onFocus={() => setActive(i)}
          onClick={() => (e.tool === 'quote' ? onQuote?.() : e.tool === 'someone' ? onSomeone() : onTool(e.tool))}
        >{e.show}</BoardButton>
      ))}
    </div>
  );
}
