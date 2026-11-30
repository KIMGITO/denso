import type { ReactElement } from 'react';
import mpesaLogo from '../../assets/payments/mpesa.png';
import airtelLogo from '../../assets/payments/airtel.png';
import type { PromptProvider } from '../../types';

const LOGOS: Readonly<Record<PromptProvider, { readonly src: string; readonly alt: string }>> = {
  mpesa: { src: mpesaLogo, alt: 'M-Pesa' },
  airtel: { src: airtelLogo, alt: 'Airtel Money' },
};

/**
 * The M-Pesa or Airtel Money logo, on a white chip so it reads in dark mode too.
 * `muted` greys it out when that network can't be prompted.
 */
export default function ProviderLogo({ provider, size = 'md', muted = false, className = '' }: {
  readonly provider: PromptProvider;
  readonly size?: 'sm' | 'md';
  readonly muted?: boolean;
  readonly className?: string;
}): ReactElement {
  const logo = LOGOS[provider];
  return (
    <span className={`inline-flex items-center justify-center shrink-0 rounded-md bg-white ring-1 ring-black/5 ${size === 'sm' ? 'h-6 px-1' : 'h-8 px-1.5'} ${className}`}>
      <img
        src={logo.src}
        alt={logo.alt}
        draggable={false}
        className={`h-full w-auto py-0.5 object-contain ${muted ? 'grayscale opacity-50' : ''}`}
      />
    </span>
  );
}
