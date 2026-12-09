// Looks for the home page's "Guides" section (engine/layout.ts guides): cards (the original),
// list, feature, tiles, swipe, compact, mosaic, duo and text. Up to six guides, newest first.
// One column or a swipe on phones, opened out from tablets up.
import { ArrowRight } from 'lucide-react';
import type { Article } from '../api';
import { NoPicture } from '../ui';
import { ArticleCard } from './ArticlesPage';

export type GuideLook = 'list' | 'feature' | 'tiles' | 'swipe' | 'compact' | 'mosaic' | 'duo' | 'text';

const href = (a: Article) => `/articles/${a.slug}`;

function Cover({ article, className }: { article: Article; className: string }) {
  return <span className={`block overflow-hidden bg-sand ${className}`}>{article.coverImageUrl ? <img src={article.coverImageUrl} alt="" loading="lazy" className="size-full object-cover" /> : <NoPicture text={article.title} />}</span>;
}

function Tile({ article, className }: { article: Article; className: string }) {
  return (
    <a href={href(article)} className={`group relative block overflow-hidden rounded-xl ${className}`}>
      <Cover article={article} className="size-full" />
      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 p-3 text-white sm:p-4"><span className="block text-xs opacity-80">{article.category}</span><span className="line-clamp-2 font-medium leading-snug">{article.title}</span></span>
    </a>
  );
}

export default function GuideLooks({ look, title, gap, articles }: { look: GuideLook; title: string; gap: string; articles: Article[] }) {
  const list = articles.slice(0, 6);
  if (list.length === 0) return null;
  const [first, ...rest] = list;
  let body;
  if (look === 'list') {
    body = (
      <ul className="grid gap-x-8 md:grid-cols-2">
        {list.map((a) => (
          <li key={a.id} className="border-b border-line">
            <a href={href(a)} className="group flex items-center gap-3 py-3">
              <Cover article={a} className="size-16 shrink-0 rounded-lg sm:size-20" />
              <span className="min-w-0 flex-1"><span className="block text-xs text-muted">{a.category}</span><span className="line-clamp-2 font-medium leading-snug group-hover:text-ember">{a.title}</span></span>
              <ArrowRight size={16} className="shrink-0 text-muted" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    );
  } else if (look === 'feature') {
    body = (
      <div className="grid gap-3 sm:gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Tile article={first} className="aspect-[4/3] lg:aspect-auto lg:min-h-[20rem]" />
        {rest.length > 0 && <ul className="grid gap-3">{rest.slice(0, 3).map((a) => (
          <li key={a.id}><a href={href(a)} className="flex gap-3 rounded-xl border border-line bg-white p-2.5"><Cover article={a} className="size-16 shrink-0 rounded-lg" /><span className="line-clamp-3 text-sm font-medium leading-snug">{a.title}</span></a></li>
        ))}</ul>}
      </div>
    );
  } else if (look === 'tiles') {
    body = <ul className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3">{list.map((a) => <li key={a.id}><Tile article={a} className="aspect-square sm:aspect-[4/3]" /></li>)}</ul>;
  } else if (look === 'swipe') {
    body = <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:mx-0 sm:px-0 [&>li]:w-[78vw] [&>li]:max-w-xs [&>li]:shrink-0 [&>li]:snap-start">{list.map((a) => <ArticleCard key={a.id} article={a} />)}</ul>;
  } else if (look === 'compact') {
    body = <ul className="grid gap-2 sm:grid-cols-2">{list.map((a) => <li key={a.id}><a href={href(a)} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 py-3 hover:border-ember/40"><span className="line-clamp-2 text-sm font-medium">{a.title}</span><ArrowRight size={15} className="shrink-0 text-muted" aria-hidden /></a></li>)}</ul>;
  } else if (look === 'mosaic') {
    body = (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:grid-rows-2">
        <Tile article={first} className="col-span-2 aspect-[4/3] lg:row-span-2 lg:aspect-auto lg:min-h-[20rem]" />
        {rest.slice(0, 4).map((a) => <Tile key={a.id} article={a} className="aspect-square" />)}
      </div>
    );
  } else if (look === 'duo') {
    body = <ul className="grid gap-3 sm:grid-cols-2 sm:gap-5">{list.slice(0, 2).map((a) => <li key={a.id}><Tile article={a} className="aspect-[4/3] lg:aspect-[16/10]" /></li>)}</ul>;
  } else {
    body = <ul className="grid gap-4 md:grid-cols-3">{list.slice(0, 3).map((a) => <li key={a.id}><a href={href(a)} className="group block"><span className="eyebrow">{a.category}</span><span className="mt-1 block font-display text-lg leading-snug group-hover:text-ember">{a.title}</span><span className="mt-1 line-clamp-3 block text-sm text-muted">{a.summary}</span></a></li>)}</ul>;
  }
  return (
    <section className={`site-gutter ${gap}`} aria-labelledby="guides-heading">
      <h2 id="guides-heading" className="display-md">{title}</h2>
      <div className="mt-4 sm:mt-5">{body}</div>
    </section>
  );
}
