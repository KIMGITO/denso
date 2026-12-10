// The Website workspace (website engine phase 4): every screen that shapes the website, beside
// a sidebar that folds to icons (a scrolling row on phones). The top bar shows whether the draft differs from the
// live website and holds Preview, Throw away and Publish (EditorActionBar, floating, draggable). Opening it needs business.update; the
// database checks the same permission on every read and write (20261206002).
import React, { useEffect, useState } from 'react';
import {
  BarChart3, Brush, ChevronsLeft, ChevronsRight, ExternalLink, FileText, Globe, Home, Image, LayoutGrid, Menu, Palette, RefreshCw, Search, Send, Trash2,
} from 'lucide-react';
import { useBusinessStore } from '../../stores/businessStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { Field, TextArea } from '../../components/shared/Input';
import { cardClass, SaveActionsSlot, secondaryClass } from './ui';
import {
  BarPanelRow, EditorActionBar, panelButtonClass, panelDangerClass, panelPrimaryClass, type BarState, type EditorAction,
} from '../../components/shared/EditorActionBar';
import { useReadiness } from './useReadiness';
import { useWebsiteDraft } from './useWebsiteDraft';
import OverviewScreen from './OverviewScreen';
import BrandScreen from './BrandScreen';
import DesignScreen from './DesignScreen';
import PagesScreen from './PagesScreen';
import HomeScreen from './HomeScreen';
import ContentScreen from './ContentScreen';
import MenuScreen from './MenuScreen';
import SeoScreen from './SeoScreen';
import PublishingScreen, { usePreview } from './PublishingScreen';
import StatsScreen from './StatsScreen';

export type WebsiteScreenId = 'overview' | 'brand' | 'design' | 'home' | 'pages' | 'content' | 'menu' | 'seo' | 'publishing' | 'stats';

const SCREENS: { id: WebsiteScreenId; label: string; icon: React.ElementType }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'brand', label: 'Brand', icon: Palette },
  { id: 'design', label: 'Design', icon: Brush },
  { id: 'home', label: 'Home page', icon: Home },
  { id: 'pages', label: 'Pages', icon: FileText },
  { id: 'content', label: 'Content', icon: Image },
  { id: 'menu', label: 'Menu', icon: Menu },
  { id: 'seo', label: 'Search engines', icon: Search },
  { id: 'publishing', label: 'Address & publishing', icon: Globe },
  { id: 'stats', label: 'Statistics', icon: BarChart3 },
];

/** Longest note kept with a published version. */
const NOTE_MAX = 200;

/** Remembers on this device whether the sidebar is folded to icons. */
const FOLD_KEY = 'website.sidebarFolded';
const readFold = () => {
  try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; }
};

const time = (iso: string) => new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function PublishBar({ go, setSlot, leaving, stay, leave }: {
  go: (screen: WebsiteScreenId) => void;
  setSlot: (el: HTMLSpanElement | null) => void;
  /** A screen change waiting on unsaved edits. */
  leaving: boolean;
  stay: () => void;
  leave: () => void;
}) {
  const { readiness } = useReadiness();
  const blockers = readiness?.blockers ?? [];
  const draft = useWebsiteDraft((s) => s.draft!);
  const busy = useWebsiteDraft((s) => s.busy);
  const conflict = useWebsiteDraft((s) => s.conflict);
  const dirty = useWebsiteDraft((s) => s.dirtyParts.length > 0);
  const { publish, discard, load, businessId } = useWebsiteDraft.getState();
  const showToast = useNotificationStore((s) => s.showToast);
  const preview = usePreview();
  const [mode, setMode] = useState<'idle' | 'publish' | 'discard'>('idle');
  const [note, setNote] = useState('');

  const status = draft.changed
    ? `Changes not published yet${draft.savedAt ? `, saved ${time(draft.savedAt)}${draft.savedBy ? ` by ${draft.savedBy}` : ''}` : ''}.`
    : draft.published
      ? `Live: version ${draft.published.number}, ${time(draft.published.at)}${draft.published.by ? ` by ${draft.published.by}` : ''}.`
      : 'Live. Nothing published from here yet.';
  const blocked = draft.changed && blockers.length > 0;
  const barState: BarState = blocked || conflict ? 'problem' : dirty || draft.changed ? 'changed' : 'saved';
  const stateLabel = dirty ? 'Unsaved' : draft.changed ? 'Not published' : 'Live';
  const publishWhy = dirty ? 'Save this screen first' : blockers.length ? 'Fix the problems listed first' : !draft.changed ? 'Nothing new to publish' : 'Publish';

  const doPublish = async () => {
    const result = await publish(note);
    if (result.ok) {
      setMode('idle');
      setNote('');
      showToast('Website', `Published as version ${result.number}. Visitors see it within about 5 minutes.`, undefined, 'success');
    } else showToast('Website', result.message ?? 'Could not publish.', undefined, 'error');
  };
  const doDiscard = async () => {
    const result = await discard();
    setMode('idle');
    if (result.ok) showToast('Website', 'Draft thrown away. The editor shows the live website again.', undefined, 'success');
    else showToast('Website', result.message ?? 'Could not throw the draft away.', undefined, 'error');
  };

  const actions: EditorAction[] = [
    { id: 'preview', label: 'Preview', icon: <ExternalLink />, onClick: preview.open, disabled: preview.opening },
    {
      id: 'publish', label: 'Publish', icon: <Send />, tone: 'primary', title: publishWhy,
      disabled: !draft.changed || busy !== null || dirty || blockers.length > 0,
      onClick: () => setMode('publish'),
    },
  ];

  const panel = (
    <>
      {leaving && (
        <BarPanelRow tone="warn" actions={<>
          <button type="button" className={panelButtonClass} onClick={stay}>Stay</button>
          <button type="button" className={panelPrimaryClass} onClick={leave}>Leave without saving</button>
        </>}>
          This screen has edits that are not saved to the draft. Leave without saving them?
        </BarPanelRow>
      )}
      {mode === 'publish' && (
        <div className="space-y-2">
          <Field label="What changed? (optional)">
            <TextArea autoFocus rows={2} maxLength={NOTE_MAX} showCount value={note} onChange={(e) => setNote(e.target.value)} placeholder="New colours and home page" />
          </Field>
          <div className="flex justify-end gap-1.5">
            <button type="button" className={panelButtonClass} onClick={() => setMode('idle')}>Cancel</button>
            <button type="button" className={panelPrimaryClass} disabled={busy !== null} onClick={doPublish}><Send /> {busy === 'publishing' ? 'Publishing…' : 'Publish now'}</button>
          </div>
        </div>
      )}
      {mode === 'discard' && (
        <BarPanelRow tone="warn" actions={<>
          <button type="button" className={panelButtonClass} onClick={() => setMode('idle')}>Keep</button>
          <button type="button" className={panelDangerClass} disabled={busy !== null} onClick={doDiscard}>Throw away</button>
        </>}>
          Throw away every unpublished change? The live website stays as it is.
        </BarPanelRow>
      )}
      <p role="status">
        {status}
        {dirty && <span className="text-amber-600 dark:text-amber-400"> This screen has unsaved edits.</span>}
      </p>
      {blocked && (
        <BarPanelRow tone="error" actions={<button type="button" className={panelButtonClass} onClick={() => go('overview')}>See what to fix</button>}>
          Publish waits until this is fixed. {blockers.map((b) => b.detail).join(' ')}
        </BarPanelRow>
      )}
      {conflict && (
        <BarPanelRow tone="warn" actions={<button type="button" className={panelButtonClass} onClick={() => businessId && load(businessId)}><RefreshCw /> Reload</button>}>
          Someone else saved the website after you opened it. Reload to see their changes.
        </BarPanelRow>
      )}
      {draft.changed && mode === 'idle' && (
        <div className="flex justify-end border-t border-app-border pt-2">
          <button type="button" className={panelButtonClass} disabled={busy !== null} onClick={() => setMode('discard')}><Trash2 /> Throw away changes</button>
        </div>
      )}
    </>
  );

  return (
    <EditorActionBar
      id="website"
      label="Website actions"
      state={barState}
      stateLabel={stateLabel}
      actions={actions}
      panel={panel}
      keepPanelOpen={leaving || mode !== 'idle'}
      alert={blocked || conflict}
      slotRef={setSlot}
    />
  );
}

export default function WebsiteView() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const draft = useWebsiteDraft((s) => s.draft);
  const draftFor = useWebsiteDraft((s) => s.businessId);
  const loadError = useWebsiteDraft((s) => s.loadError);
  const dirtyParts = useWebsiteDraft((s) => s.dirtyParts);
  const load = useWebsiteDraft((s) => s.load);
  const [screen, setScreen] = useState<WebsiteScreenId>('overview');
  const [leaving, setLeaving] = useState<WebsiteScreenId | null>(null);
  const [slot, setSlot] = useState<HTMLSpanElement | null>(null);
  const [folded, setFolded] = useState(readFold);
  const toggleFold = () => setFolded((was) => {
    try { localStorage.setItem(FOLD_KEY, was ? '0' : '1'); } catch { /* the choice just isn't remembered */ }
    return !was;
  });

  useEffect(() => {
    if (businessId) load(businessId);
  }, [businessId, load]);

  // Changing screens with unsaved edits asks first: the edits live only on that screen.
  const go = (next: WebsiteScreenId) => {
    if (next === screen) return;
    if (dirtyParts.length > 0) setLeaving(next);
    else setScreen(next);
  };

  const ready = draft && draftFor === businessId;
  const body = (() => {
    switch (screen) {
      case 'overview': return <OverviewScreen go={go} />;
      case 'brand': return <BrandScreen />;
      case 'design': return <DesignScreen />;
      case 'home': return <HomeScreen />;
      case 'pages': return <PagesScreen />;
      case 'content': return <ContentScreen />;
      case 'menu': return <MenuScreen />;
      case 'seo': return <SeoScreen />;
      case 'publishing': return <PublishingScreen />;
      case 'stats': return <StatsScreen />;
    }
  })();

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* Wide screens: a sidebar that folds to icons for more room. Phones: a scrolling row. */}
      <nav aria-label="Website" className={`shrink-0 border-b border-app-border transition-[width] lg:border-b-0 lg:border-r ${folded ? 'lg:w-16' : 'lg:w-56'}`}>
        <div className={`hidden items-center pb-2 pt-4 lg:flex ${folded ? 'justify-center px-2' : 'justify-between pl-4 pr-2'}`}>
          {!folded && <h1 className="font-display text-xl font-bold text-app-text">Website</h1>}
          <button
            type="button"
            onClick={toggleFold}
            className="grid size-9 place-items-center rounded-lg text-app-text-muted transition hover:bg-app-bg hover:text-app-text"
            title={folded ? 'Show the menu' : 'Fold the menu'}
            aria-label={folded ? 'Show the menu' : 'Fold the menu'}
            aria-expanded={!folded}
          >
            {folded ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
          </button>
        </div>
        <ul className="no-scrollbar flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible">
          {SCREENS.map((s) => {
            const on = s.id === screen;
            const Icon = s.icon;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={on ? 'page' : undefined}
                  onClick={() => go(s.id)}
                  title={folded ? s.label : undefined}
                  className={`flex min-h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition ${folded ? 'lg:justify-center lg:px-0' : ''} ${on ? 'bg-brand-500/15 text-app-text' : 'text-app-text-muted hover:bg-app-bg hover:text-app-text'}`}
                >
                  <Icon size={16} className={`shrink-0 ${on ? 'text-brand-500' : ''}`} />
                  <span className={folded ? 'lg:sr-only' : ''}>{s.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="min-w-0 flex-1 overflow-y-auto p-4 pb-editor-bar sm:p-6 sm:pb-editor-bar">
        {!businessId && <p className="text-sm text-app-text-muted">Choose a business first.</p>}
        {businessId && loadError && !ready && (
          <div className={`${cardClass} flex flex-wrap items-center justify-between gap-2 text-sm text-app-text-muted`}>
            {loadError}
            <button type="button" className={secondaryClass} onClick={() => load(businessId)}><RefreshCw size={15} /> Try again</button>
          </div>
        )}
        {businessId && !loadError && !ready && <p className="text-sm text-app-text-muted">Opening the website…</p>}
        {ready && (
          <SaveActionsSlot.Provider value={slot}>
          <div className="space-y-4">
            {/* Status, Save, Preview and Publish float over the screen (drag to move). */}
            <PublishBar go={go} setSlot={setSlot} leaving={leaving !== null} stay={() => setLeaving(null)} leave={() => { if (leaving) setScreen(leaving); setLeaving(null); }} />
            {body}
          </div>
          </SaveActionsSlot.Provider>
        )}
      </div>
    </div>
  );
}
