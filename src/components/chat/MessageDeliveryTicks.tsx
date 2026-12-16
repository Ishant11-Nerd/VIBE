import React, { useId } from 'react';
import { Clock } from 'lucide-react';
import {
  buildDeliveryStatusLabel,
  MessageDeliveryState,
} from '../../lib/messagingUtils';
import { Message } from '../../types/vibe';

interface MessageDeliveryTicksProps {
  state: MessageDeliveryState;
  message: Pick<Message, 'senderId' | 'deliveredAt' | 'readAt'>;
}

/**
 * Three-state message delivery indicator inspired by VIBE's dual-chevron emblem:
 * - State 1 (sent): Single crisp VIBE chevron
 * - State 2 (delivered): Double VIBE chevrons in neutral tone
 * - State 3 (read): Double VIBE chevrons in bold neon blue (#3B82F6) & red (#EF4444)
 */
export const MessageDeliveryTicks: React.FC<MessageDeliveryTicksProps> = ({ state, message }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const label = buildDeliveryStatusLabel(state, message);

  if (state === 'sending') {
    return (
      <span
        className="inline-flex items-center"
        title={label}
        aria-label={label}
        data-delivery-state="sending"
      >
        <Clock className="w-3 h-3 opacity-80" />
      </span>
    );
  }

  if (state === 'sent') {
    return (
      <span
        className="inline-flex items-center"
        title={label}
        aria-label={label}
        data-delivery-state="sent"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0 opacity-80"
          aria-hidden="true"
        >
          <path
            d="M4.5 7.5 L12 16 L19.5 7.5"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  if (state === 'delivered') {
    return (
      <span
        className="inline-flex items-center"
        title={label}
        aria-label={label}
        data-delivery-state="delivered"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0 opacity-90"
          aria-hidden="true"
        >
          <path
            d="M4 5.5 L12 14 L20 5.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.75 11.75 L12 18.75 L18.25 11.75"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  // State 3: Read — Bold neon VIBE blue (#3B82F6 / #60A5FA) + red (#EF4444 / #FB7185) double chevrons
  // Wrapped with a subtle dark backing stroke so both neon chevrons remain crisp on light or dark/blue/rose bubbles.
  return (
    <span
      className="inline-flex items-center"
      title={label}
      aria-label={label}
      data-delivery-state="read"
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        style={{
          filter:
            'drop-shadow(0 0 2.5px rgba(59, 130, 246, 0.72)) drop-shadow(0 0 2.5px rgba(239, 68, 68, 0.65))',
        }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-blue`} x1="4" y1="5" x2="20" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id={`${uid}-red`} x1="5" y1="11" x2="19" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F87171" />
            <stop offset="55%" stopColor="#EF4444" />
            <stop offset="100%" stopColor="#FB7185" />
          </linearGradient>
        </defs>
        {/* High-contrast halo so neon chevrons stay razor-sharp even on vivid blue or red bubbles */}
        <path
          d="M4 5.5 L12 14 L20 5.5"
          stroke="rgba(9, 13, 22, 0.78)"
          strokeWidth="4.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M5.75 11.75 L12 18.75 L18.25 11.75"
          stroke="rgba(9, 13, 22, 0.78)"
          strokeWidth="4.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Neon VIBE Blue top chevron */}
        <path
          d="M4 5.5 L12 14 L20 5.5"
          stroke={`url(#${uid}-blue)`}
          strokeWidth="2.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Neon VIBE Red bottom chevron */}
        <path
          d="M5.75 11.75 L12 18.75 L18.25 11.75"
          stroke={`url(#${uid}-red)`}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
};
