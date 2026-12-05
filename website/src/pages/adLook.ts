// Class names for the advert cards' look (website/src/siteLook.ts and adCards.ts). Pure functions,
// written out in full so Tailwind finds every class. With the original look the classes are the
// ones the cards always had. The card HEIGHT comes only from posterFrame, so every card in a row
// is the same height whatever picture place each card chose.
import type { AdPicture, AdTextPlace } from '../adCards';
import type { ButtonLook, CardLook } from '../siteLook';

const HEIGHT = { short: 'aspect-[16/9]', standard: 'aspect-[4/3]', tall: 'aspect-[3/4]' } as const;
const CORNERS = { rounded: 'rounded-xl', slight: 'rounded-md', square: 'rounded-none' } as const;
const JUSTIFY = { top: 'justify-start', middle: 'justify-center', bottom: 'justify-end' } as const;
const SELF = { top: 'self-start', middle: 'self-center', bottom: 'self-end' } as const;

/** The card's outer shape: its height and corners. */
export function posterFrame(cards: CardLook): string {
  return `group relative flex ${HEIGHT[cards.height]} overflow-hidden ${CORNERS[cards.corners]}`;
}

/**
 * Where the picture and the words go. `box` is true when the words sit on a shaded box over a
 * photo (the caller gives it the tone colour at 90%); `buttonGap` keeps the button at the bottom
 * only when the words are at the top.
 */
export function posterParts(layout: { picture: AdPicture; textPlace: AdTextPlace }): { image: string; text: string; box: boolean; buttonGap: string } {
  const { picture, textPlace } = layout;
  const hover = 'transition duration-700 group-hover:scale-105';
  const buttonGap = textPlace === 'top' ? 'mt-auto' : 'mt-3';
  switch (picture) {
    case 'left':
      return {
        image: `absolute bottom-0 left-0 h-[78%] w-[52%] object-contain object-bottom drop-shadow-[0_12px_14px_rgba(35,22,14,0.25)] ${hover}`,
        text: `relative z-10 ml-auto flex w-[62%] flex-col p-4 sm:p-5 lg:p-6 ${JUSTIFY[textPlace]}`,
        box: false, buttonGap,
      };
    case 'top':
      return {
        image: `absolute inset-x-0 top-0 h-[52%] w-full object-contain object-center p-3 ${hover}`,
        text: `relative z-10 mt-auto flex h-[48%] w-full flex-col overflow-hidden px-4 pb-4 sm:px-5 ${JUSTIFY[textPlace]}`,
        box: false, buttonGap,
      };
    case 'background':
      return {
        image: `absolute inset-0 size-full object-cover ${hover}`,
        text: `relative z-10 m-3 flex w-[78%] flex-col rounded-lg p-3 sm:p-4 ${SELF[textPlace]}`,
        box: true, buttonGap: 'mt-3',
      };
    default:
      return {
        image: `absolute bottom-0 right-0 h-[78%] w-[52%] object-contain object-bottom drop-shadow-[0_12px_14px_rgba(35,22,14,0.25)] ${hover}`,
        text: `relative z-10 flex w-[62%] flex-col p-4 sm:p-5 lg:p-6 ${JUSTIFY[textPlace]}`,
        box: false, buttonGap,
      };
  }
}

/** The card's button: a pill, a square button, or a text link with an arrow (no background). */
export function posterButton(b: ButtonLook): string {
  const base = 'inline-flex w-fit items-center gap-1 text-xs font-semibold sm:text-sm';
  return b === 'link' ? `${base} underline underline-offset-4` : `${base} ${b === 'square' ? 'rounded-md' : 'rounded-full'} px-3.5 py-1.5`;
}
