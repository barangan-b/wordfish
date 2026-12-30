import type { ReactNode } from 'react';
import type { Badge } from '../engine/classifier.ts';

const COLORS: Record<Badge, string> = {
  brilliant: '#0E8FA8',
  great: '#3D6FE0',
  best: '#2F8A4C',
  book: '#8A6A4A',
  good: '#557A62',
  inaccuracy: '#B07400',
  mistake: '#CF5A17',
  blunder: '#C92A2A',
};

const symbol = (text: string) => (
  <text x="16" y="23" textAnchor="middle" fontSize="22" fontWeight="600" fill="#fff">
    {text}
  </text>
);

const MARKS: Record<Badge, ReactNode> = {
  brilliant: symbol('!!'),
  great: symbol('!'),
  best: (
    <polygon
      points="16,7 18.6,13 25,13.5 20.1,17.7 21.6,24 16,20.6 10.4,24 11.9,17.7 7,13.5 13.4,13"
      fill="#fff"
    />
  ),
  book: (
    <path
      d="M16 11v12M16 11c-2-1.8-5-2-8-1.500v11.500c3-.5 6-.3 8 2 2-2.300 5-2.500 8-2V9.500c-3-.5-6-.3-8 1.500z"
      fill="none"
      stroke="#fff"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  ),
  good: (
    <path
      d="M9.500 16.500l4.500 4.500 8.500-9.500"
      fill="none"
      stroke="#fff"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  inaccuracy: symbol('?!'),
  mistake: symbol('?'),
  blunder: symbol('??'),
};

/** Decorative: always show the badge's name next to it. */
export function BadgeIcon({ badge, size }: { badge: Badge; size: number }) {
  return (
    <svg
      data-badge={badge}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="16" cy="16" r="16" fill={COLORS[badge]} />
      {MARKS[badge]}
    </svg>
  );
}
