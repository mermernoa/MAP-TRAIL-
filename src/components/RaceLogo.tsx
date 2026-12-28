import { useState } from 'react';
import type { RaceEvent } from '../data/types';

interface Props {
  event: RaceEvent;
  size: 'sm' | 'md' | 'lg';
}

/** Logo de la course sur une plaque blanche ; rien ne s'affiche s'il manque ou ne se charge pas. */
export function RaceLogo({ event, size }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!event.logo || failed === event.logo) return null;
  return (
    <span className={`race-logo race-logo-${size}`}>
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
