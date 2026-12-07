// src/components/checkout/PaymentLogos.tsx
// The marks people look for when choosing how to pay: M-Pesa (the app's own picture), Visa,
// Mastercard, Google Pay and Apple Pay. Each sits on a white chip so it reads in dark mode too.
// Drawn inline so they load with the screen (no extra downloads while paying).

import type { ReactElement, ReactNode } from 'react';
import mpesaLogo from '../../assets/payments/mpesa.png';

function Chip({ children, label, dark = false }: { children: ReactNode; label: string; dark?: boolean }): ReactElement {
  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-flex h-7 items-center justify-center rounded-md px-1.5 ring-1 shrink-0 ${dark ? 'bg-black ring-black' : 'bg-white ring-black/10'}`}
    >
      {children}
    </span>
  );
}

export function MpesaMark(): ReactElement {
  return (
    <Chip label="M-Pesa">
      <img src={mpesaLogo} alt="" draggable={false} className="h-5 w-auto object-contain" />
    </Chip>
  );
}

export function VisaMark(): ReactElement {
  return (
    <Chip label="Visa">
      <svg viewBox="0 0 48 16" className="h-3.5 w-auto" aria-hidden>
        <text x="24" y="13.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="16" fontWeight="900"
          fontStyle="italic" fill="#1A1F71" letterSpacing="-0.5">VISA</text>
      </svg>
    </Chip>
  );
}

export function MastercardMark(): ReactElement {
  return (
    <Chip label="Mastercard">
      <svg viewBox="0 0 32 20" className="h-4 w-auto" aria-hidden>
        <circle cx="12" cy="10" r="8" fill="#EB001B" />
        <circle cx="20" cy="10" r="8" fill="#F79E1B" />
        <path d="M16 3.07a8 8 0 0 1 0 13.86a8 8 0 0 1 0-13.86z" fill="#FF5F00" />
      </svg>
    </Chip>
  );
}

export function GooglePayMark(): ReactElement {
  return (
    <Chip label="Google Pay">
      <svg viewBox="0 0 52 20" className="h-4 w-auto" aria-hidden>
        <path d="M17.6 10.2c0-.6-.05-1.1-.15-1.6H10v3.05h4.3a3.7 3.7 0 0 1-1.6 2.4v2h2.6c1.5-1.4 2.3-3.4 2.3-5.85z" fill="#4285F4" />
        <path d="M10 18c2.16 0 3.97-.72 5.3-1.95l-2.6-2c-.72.48-1.63.77-2.7.77-2.08 0-3.84-1.4-4.47-3.29H2.85v2.07A8 8 0 0 0 10 18z" fill="#34A853" />
        <path d="M5.53 11.53A4.8 4.8 0 0 1 5.28 10c0-.53.09-1.05.25-1.53V6.4H2.85a8 8 0 0 0 0 7.2l2.68-2.07z" fill="#FBBC04" />
        <path d="M10 5.18c1.17 0 2.23.4 3.06 1.2l2.3-2.3A7.7 7.7 0 0 0 10 2a8 8 0 0 0-7.15 4.4l2.68 2.07C6.16 6.58 7.92 5.18 10 5.18z" fill="#EA4335" />
        <text x="21" y="14.5" fontFamily="Arial, Helvetica, sans-serif" fontSize="12" fontWeight="600" fill="#5F6368">Pay</text>
      </svg>
    </Chip>
  );
}

export function ApplePayMark(): ReactElement {
  return (
    <Chip label="Apple Pay" dark>
      <svg viewBox="0 0 46 20" className="h-4 w-auto" aria-hidden>
        <path
          d="M10.9 10.6c0-1.6 1.3-2.4 1.4-2.4a3 3 0 0 0-2.4-1.3c-1-.1-2 .6-2.5.6s-1.3-.6-2.2-.6A3.2 3.2 0 0 0 2.5 8.6c-1.2 2-.3 5.1.9 6.8.6.8 1.2 1.7 2.1 1.7s1.2-.6 2.2-.6 1.3.6 2.2.5 1.5-.8 2-1.7a7 7 0 0 0 .9-1.9 2.9 2.9 0 0 1-1.9-2.8zM9.3 5.8a2.9 2.9 0 0 0 .7-2.1 3 3 0 0 0-2 1 2.8 2.8 0 0 0-.7 2 2.5 2.5 0 0 0 2-.9z"
          fill="#fff"
        />
        <text x="16" y="15" fontFamily="-apple-system, Helvetica, Arial, sans-serif" fontSize="12.5" fontWeight="600" fill="#fff">Pay</text>
      </svg>
    </Chip>
  );
}
