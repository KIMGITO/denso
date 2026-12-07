// src/components/shared/Loader.tsx
// The one loading look in the app: the animated DS logo, always centred where it sits.
// The pictures come from scripts/denso-icon/generate.py (public/denso-loader*.svg, denso-mark*.svg);
// change the logo there, never here.
//
//   <Loader size="page" />                 whole screen (app start, a screen opening)      96 px
//   <Loader />                             a card, panel, list or sheet still filling      56 px
//   <Loader size="inline" />               inside a button or beside a line of text        16 px
//   <Loader label="Loading orders…" />     a line under the logo (beside it when inline)
//   <Loader px={24} size="inline" />       any other size
//
// Page and section show the logo with its three pulsing dots; inline is too small for the dots,
// so the mark itself breathes (index.css .ds-breathe).

import React from 'react';

export type LoaderSize = 'page' | 'section' | 'inline';

const PAGE_PX = 96;
const SECTION_PX = 56;
const INLINE_PX = 16;
const PX: Record<LoaderSize, number> = { page: PAGE_PX, section: SECTION_PX, inline: INLINE_PX };

interface LoaderProps {
  size?: LoaderSize;
  /** Pixel size of the logo, when the default for the size is not right. */
  px?: number;
  /** Short line said with the logo. Leave out for the logo alone. */
  label?: React.ReactNode;
  className?: string;
}

/** Light and dark pictures, swapped by the app's own theme (.dark), like the rest of the app. */
function Pictures({ inline, px }: { inline: boolean; px: number }) {
  const light = inline ? '/denso-mark.svg' : '/denso-loader.svg';
  const dark = inline ? '/denso-mark-dark.svg' : '/denso-loader-dark.svg';
  const cls = inline ? 'ds-breathe shrink-0' : 'shrink-0';
  return (
    <>
      <img src={light} width={px} height={px} alt="" aria-hidden="true" draggable={false} className={`${cls} dark:hidden`} />
      <img src={dark} width={px} height={px} alt="" aria-hidden="true" draggable={false} className={`${cls} hidden dark:block`} />
    </>
  );
}

export function Loader({ size = 'section', px, label, className = '' }: LoaderProps) {
  const inline = size === 'inline';
  const n = px ?? PX[size];
  const a11y = { role: 'status' as const, 'aria-live': 'polite' as const, 'aria-label': typeof label === 'string' ? label : 'Loading' };

  if (inline) {
    return (
      <span {...a11y} className={`inline-flex items-center justify-center gap-2 align-middle ${className}`}>
        <Pictures inline px={n} />
        {label ? <span>{label}</span> : null}
      </span>
    );
  }

  const box =
    size === 'page'
      ? 'flex-1 min-h-dvh w-full gap-3 bg-app-bg text-app-text-muted'
      : 'w-full min-h-[8rem] h-full gap-2 py-6 text-app-text-muted';
  return (
    <div {...a11y} className={`flex flex-col items-center justify-center text-center ${box} ${className}`}>
      <Pictures inline={false} px={n} />
      {label ? <p className={size === 'page' ? 'text-sm' : 'text-xs'}>{label}</p> : null}
    </div>
  );
}

export default Loader;
