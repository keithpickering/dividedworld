/**
 * A card's info, the body of the dialog the Vending Machine and the Cards page both open: the card's face at the sheet's size beside its
 * price line, its rules in words and, where the caller has them, its steps (the browser's previous and next) under the words. The caller
 * builds the price line, because a machine says what a slot costs and the browser says where a card is to be had.
 */
import type { ReactNode } from 'react';
import type { CardFace } from './faces.ts';
import { FactsTable } from './FactsTable.tsx';
import { Postcard, cardLabel } from './Postcard.tsx';
import './card-info.css';

export function CardInfo({ face, price, steps }: { readonly face: CardFace; readonly price: ReactNode; readonly steps?: ReactNode }) {
  return (
    <div className="kb-vending-about-body kb-vending-about-card" data-kb-alignment={face.alignment}>
      <Postcard as="article" face={face} size="sheet" aria-label={cardLabel(face, 'sheet')} />
      <div className="kb-vending-about-text">
        <p className="kb-vending-about-price kb-num">{price}</p>
        {face.facts ? <FactsTable facts={face.facts} headingLevel={3} /> : face.says !== '' && <p className="kb-vending-about-says">{face.says}</p>}
        {steps}
      </div>
    </div>
  );
}
