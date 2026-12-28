import './avatar.css';

/**
 * A character's picture, or the first letter of its name where it has none. It is decoration beside a name read in words, so it is
 * `aria-hidden` and its picture has no alt: a reader hears the name, never the face. The letter is the name's first code point, so a
 * name that starts with an emoji or an astral letter is not split. avatar.css draws it; its size and border are the caller's class.
 * `lazy` fetches the picture only when it comes near the screen, for a list of many. The `data-kb-` marks are the caller's, for its class to style by.
 */
export function Avatar({ src, name, className, lazy = false, ...marks }: {
  readonly src: string | null;
  readonly name: string;
  readonly className?: string;
  readonly lazy?: boolean;
  readonly 'data-kb-own'?: '';
  readonly 'data-kb-size'?: 'card';
}) {
  return (
    <span className={className ? `kb-avatar ${className}` : 'kb-avatar'} aria-hidden="true" {...marks}>
      {src ? <img src={src} alt="" {...(lazy ? { loading: 'lazy', decoding: 'async' } as const : {})} /> : <span className="kb-avatar-none kb-glass-display-face">{[...name][0]}</span>}
    </span>
  );
}
