// More ways to open the home page (engine/layout.ts hero): mirror, film, duo, trio and band.
// Words come from the first saved slide, else the brand's tagline (useHeroWords). Pictures are the
// products the owner picked for the look's spots, else the shop's usual opening pictures. A
// look with too few pictures falls back to the statement opening so it is never empty.
import { ArrowRight } from 'lucide-react';
import type { SpotPick } from '../engine/layout';
import { productPaths } from '../seo';
import { useStorefront } from '../store';
import { bannerGutter, cornerClass, tileCornerClass } from './heroLook';
import { HeroStatement } from './HomeSections';
import { useHeroWords } from './HomeShowcase';
import { heroPictures } from './spots';
import { useSiteLook } from './useLook';

export type HeroLook = 'mirror' | 'film' | 'duo' | 'trio' | 'colourband';

const SPOTS: Record<HeroLook, number> = { mirror: 1, film: 1, colourband: 1, duo: 2, trio: 3 };

function Buttons({ words, light = false }: { words: ReturnType<typeof useHeroWords>; light?: boolean }) {
  return (
    <div className="mt-5 pill-row gap-2.5 sm:mt-6">
      <a href={words.cta.href} className={light ? 'btn bg-white text-ink hover:bg-cream' : 'btn btn-primary'}>{words.cta.label} <ArrowRight size={16} aria-hidden /></a>
      <a href={words.second.href} className={light ? 'btn border border-white/60 text-white hover:bg-white/10' : 'btn btn-secondary'}>{words.second.label}</a>
    </div>
  );
}

export default function HeroLooks({ look, picks }: { look: HeroLook; picks: readonly (SpotPick | null)[] }) {
  const words = useHeroWords();
  const { products } = useStorefront();
  const banner = useSiteLook().banner;
  const spots = heroPictures(words.pictures, picks, products, productPaths(products), SPOTS[look]);
  if (spots.length < SPOTS[look]) return <HeroStatement variant="statement" picks={picks} />;
  const frame = banner.width === 'full' ? 'rounded-none' : cornerClass(banner.corners);
  const tile = `overflow-hidden ${tileCornerClass(banner.corners)} bg-sand`;
  const [a, b, c] = spots;

  if (look === 'mirror') {
    return (
      <section className="site-gutter pt-3 sm:pt-6" aria-label="Welcome">
        <div className="grid items-center gap-6 sm:grid-cols-2 lg:gap-12">
          <a href={a.href} className={`product-media block ${tile} sm:max-h-[34rem]`}><img src={a.src} alt="" fetchPriority="high" className="size-full [object-fit:var(--img-fit,cover)]" /></a>
          <div>
            <p className="eyebrow">{words.name}</p>
            <h1 className="display-xl mt-2 max-w-[18ch]">{words.title}</h1>
            {words.body && <p className="mt-3 max-w-md text-sm text-muted sm:text-base">{words.body}</p>}
            <Buttons words={words} />
          </div>
        </div>
      </section>
    );
  }
  if (look === 'film') {
    return (
      <section className={`${bannerGutter(banner.width)}pt-3 sm:pt-6`} aria-label="Welcome">
        <div className={`relative overflow-hidden ${frame} bg-sand`}>
          <img src={a.src} alt="" fetchPriority="high" className="aspect-[3/4] w-full object-cover min-[480px]:aspect-[4/3] md:aspect-[21/9]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" aria-hidden />
          <div className="absolute inset-x-4 bottom-4 text-white sm:inset-x-8 sm:bottom-8 lg:inset-x-12 lg:bottom-12">
            <p className="text-sm font-medium opacity-85">{words.name}</p>
            <h1 className="display-xl mt-1 max-w-[20ch]">{words.title}</h1>
            {words.body && <p className="mt-2 hidden max-w-xl text-sm opacity-90 sm:block sm:text-base">{words.body}</p>}
            <Buttons words={words} light />
          </div>
        </div>
      </section>
    );
  }
  if (look === 'colourband') {
    return (
      <section className={`${bannerGutter(banner.width)}pt-3 sm:pt-6`} aria-label="Welcome">
        <div className={`grid items-center gap-6 ${frame} bg-hero px-5 py-8 text-white sm:grid-cols-[1.3fr_1fr] sm:px-10 sm:py-12 lg:px-14`}>
          <div className="max-sm:order-2">
            <p className="text-sm font-medium opacity-80">{words.name}</p>
            <h1 className="display-xl mt-2 max-w-[18ch]">{words.title}</h1>
            {words.body && <p className="mt-3 max-w-lg text-sm opacity-85 sm:text-base">{words.body}</p>}
            <Buttons words={words} light />
          </div>
          <a href={a.href} className="mx-auto block aspect-square w-3/4 max-w-xs overflow-hidden rounded-full bg-white/10 sm:w-full sm:max-w-sm">
            <img src={a.src} alt="" fetchPriority="high" className="size-full object-cover" />
          </a>
        </div>
      </section>
    );
  }
  // duo and trio: the words centred above, then the pictures side by side (stacked on a phone).
  return (
    <section className="site-gutter pt-3 sm:pt-6" aria-label="Welcome">
      <div className="mx-auto max-w-2xl text-center">
        <p className="eyebrow">{words.name}</p>
        <h1 className="display-xl mt-2">{words.title}</h1>
        {words.body && <p className="mt-3 text-sm text-muted sm:text-base">{words.body}</p>}
        <div className="flex justify-center"><Buttons words={words} /></div>
      </div>
      <div className={`mt-6 grid gap-2.5 sm:mt-8 sm:gap-4 ${look === 'duo' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
        {[a, b, c].filter(Boolean).map((s, i) => (
          <a key={i} href={s.href} className={`block ${tile} ${look === 'duo' ? 'aspect-[4/3]' : 'aspect-[4/3] sm:aspect-[3/4]'}`}>
            <img src={s.src} alt="" loading={i === 0 ? undefined : 'lazy'} className="size-full object-cover" />
          </a>
        ))}
      </div>
    </section>
  );
}
