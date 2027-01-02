import { useState } from 'react';
import type { RaceEvent } from '../data/types';

interface Props {
  event: RaceEvent;
  size: 'sm' | 'md' | 'lg';
}

/** Fin de lien ajoutée dans la feuille quand un logo blanc a besoin d'une plaque bleu nuit. */
export const DARK_PLATE = '#fond-sombre';

/** Logo de la course sur une plaque (blanche, ou bleu nuit pour un logo clair) ; rien ne s'affiche s'il manque ou ne se charge pas. */
export function RaceLogo({ event, size }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!event.logo || failed === event.logo) return null;
  const dark = event.logo.endsWith(DARK_PLATE);
  return (
    <span className={`race-logo race-logo-${size}${dark ? ' race-logo-dark' : ''}`}>
      <img
        src={event.logo}
        alt={size === 'lg' ? `Logo ${event.name}` : ''}
        loading={size === 'lg' ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(event.logo!)}
      />
    </span>
  );
}
