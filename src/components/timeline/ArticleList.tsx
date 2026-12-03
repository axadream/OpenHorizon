import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Article, Feed } from '@/db/schema';
import { Button } from '@/components/ui/Button';
import { toggleFavorite, toggleReadLater, toggleRead } from '@/features/articles/articleActions';
import {
  deleteArticleWithUndo,
  reportFailure,
  toggleFavoriteWithToast,
} from '@/features/articles/articleCommands';
import type { LayoutMode } from '@/features/appearance/appearance';
import { useAppearanceStore } from '@/features/appearance/appearanceStore';
import type { GesturePoint } from '@/hooks/useLongPress';
import { t, useIsRtl, useLocale } from '@/i18n/i18n';
import { setTimelineIds } from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';
import { toast } from '@/lib/toast';
import { ArticleRow } from './ArticleRow';

export interface ArticleListProps {
  articles: readonly Article[];
  feedMap: ReadonlyMap<string, Feed>;
  /** View name, used for the list label. */
  label: string;
  density: 'comfortable' | 'compact';
  layout: LayoutMode;
  selectedId: string | null;
  recentCutoff: number;
  /** True when the page is full and more articles may exist. */
  canLoadMore: boolean;
}

/*
 * Module-level handlers: identities never change, so memoised rows never re-render because
 * of a callback. Store writes go through getState() to avoid subscribing this component.
 */
function select(id: string): void {
  const ui = useUiStore.getState();
  ui.selectArticle(id, { openOnMobile: true });
  // Reading layout: choosing an article hands the screen to the reader (J/K keeps the list open).
  if (useAppearanceStore.getState().layoutMode === 'reading') ui.setTimelineOverlay(false);
}

function report(action: Promise<unknown>, message: () => string): void {
  action.catch(() => toast.error(message()));
}

const onToggleFavorite = (id: string) => report(toggleFavorite(id), () => t('article.couldNotFavorite'));
const onToggleReadLater = (id: string) => report(toggleReadLater(id), () => t('article.couldNotLater'));
const onToggleRead = (id: string) => report(toggleRead(id), () => t('article.couldNotReadState'));
const onLoadMore = () => useUiStore.getState().loadMore();

/* Gestures: swipe deletes (undoable), swipe favorites (announced), long press opens the sheet. */
const onSwipeDelete = (id: string) =>
  void deleteArticleWithUndo(id).catch(reportFailure(t('article.couldNotDelete')));
const onSwipeFavorite = (id: string) =>
  void toggleFavoriteWithToast(id).catch(reportFailure(t('article.couldNotFavorite')));
const onOpenActions = (id: string, point: GesturePoint) =>
  useUiStore.getState().openDialog('articleActions', { articleId: id, x: point.x, y: point.y });

/** The row's primary button. */
function rowButton(id: string): HTMLElement | null {
  return document.getElementById(`article-${id}`)?.querySelector<HTMLElement>('[data-row-main]') ?? null;
}

/** A removed row's focus is restored after the action sheet has closed and tried its own return. */
const REFOCUS_DELAY_MS = 150;

/** Opens the action sheet for a row from the keyboard, anchored to the row's start edge. */
function openActionsForRow(id: string): void {
  const rect = document.getElementById(`article-${id}`)?.getBoundingClientRect();
  onOpenActions(id, rect ? { x: rect.left + 24, y: rect.top + rect.height / 2 } : { x: 0, y: 0 });
}

/**
 * List of timeline rows (DESIGN §6.4): a plain list with one primary button per article, so touch
 * screen readers can walk it. The keyboard has one Tab stop (roving tabindex on the "active" row);
 * ArrowUp/ArrowDown/Home/End move focus, Enter and Space are the button's own click. Also publishes
 * the ordered ids to the store for the keyboard hook.
 */
export function ArticleList({ articles, feedMap, label, density, layout, selectedId, recentCutoff, canLoadMore }: ArticleListProps) {
  const ids = useMemo(() => articles.map((a) => a.id), [articles]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const locale = useLocale();
  const rtl = useIsRtl();
  const listRef = useRef<HTMLUListElement>(null);
  /** The row that last had focus and its position, to recover when it is removed. */
  const focused = useRef<{ id: string; index: number } | null>(null);

  useEffect(() => {
    setTimelineIds(ids);
  }, [ids]);

  // A moved selection becomes the active row (state derived during render).
  const [seenSelected, setSeenSelected] = useState(selectedId);
  if (seenSelected !== selectedId) {
    setSeenSelected(selectedId);
    if (selectedId !== null) setActiveId(selectedId);
  }

  // Active row: the last focused or selected one if still listed, else the selection, else the first row.
  const activeInList = activeId !== null && ids.includes(activeId);
  const selectedInList = selectedId !== null && ids.includes(selectedId);
  const active = activeInList ? activeId : selectedInList ? selectedId : (ids[0] ?? null);

  // The selection moved (J/K): focus follows if it is in the list.
  useEffect(() => {
    if (selectedId === null) return;
    const list = listRef.current;
    const el = document.activeElement;
    if (!list || !el || !list.contains(el)) return;
    if (el.closest('li')?.id !== `article-${selectedId}`) rowButton(selectedId)?.focus();
  }, [selectedId]);

  // The focused row was removed (delete, filter): focus its neighbour instead of leaving it on body.
  useEffect(() => {
    const last = focused.current;
    if (!last) return;
    const index = ids.indexOf(last.id);
    if (index >= 0) {
      last.index = index;
      return;
    }
    const timer = window.setTimeout(() => {
      focused.current = null;
      const next = ids[Math.min(last.index, ids.length - 1)];
      if (next !== undefined && document.activeElement === document.body) rowButton(next)?.focus();
    }, REFOCUS_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ids]);

  const onRowSelect = useCallback((id: string) => {
    setActiveId(id);
    select(id);
  }, []);

  const onFocusRow = useCallback((id: string) => {
    const rows = Array.from(listRef.current?.children ?? []);
    focused.current = { id, index: rows.findIndex((row) => row.id === `article-${id}`) };
    setActiveId(id);
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const rowId = (e.target as HTMLElement).closest('li')?.id;
    const index = ids.findIndex((id) => `article-${id}` === rowId);
    if (index < 0) return;
    let next: number;
    switch (e.key) {
      case 'ArrowDown':
        next = Math.min(index + 1, ids.length - 1);
        break;
      case 'ArrowUp':
        next = Math.max(index - 1, 0);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = ids.length - 1;
        break;
      case 'ContextMenu':
      case 'F10':
        // The Menu key and Shift+F10 open the same sheet a long press does.
        if (e.key === 'F10' && !e.shiftKey) return;
        e.preventDefault();
        openActionsForRow(ids[index]);
        return;
      default:
        return;
    }
    e.preventDefault();
    const button = rowButton(ids[next]);
    button?.focus();
    button?.scrollIntoView?.({ block: 'nearest' });
  };

  return (
    <>
      <ul
        ref={listRef}
        id="timeline-list"
        // Explicit: Safari drops list semantics from a list without list styles.
        role="list"
        aria-label={t('timeline.articlesLabel', { title: label })}
        onKeyDown={onKeyDown}
        className="min-h-full"
      >
        {articles.map((article, index) => {
          const feed = feedMap.get(article.feedId);
          return (
            <ArticleRow
              key={article.id}
              article={article}
              feedTitle={feed?.title ?? t('common.unknownFeed')}
              feedFaviconUrl={feed?.faviconUrl}
              selected={article.id === selectedId}
              tabbable={article.id === active}
              index={index}
              layout={layout}
              density={density}
              recentCutoff={recentCutoff}
              rtl={rtl}
              locale={locale}
              onSelect={onRowSelect}
              onFocusRow={onFocusRow}
              onToggleFavorite={onToggleFavorite}
              onToggleReadLater={onToggleReadLater}
              onToggleRead={onToggleRead}
              onSwipeDelete={onSwipeDelete}
              onSwipeFavorite={onSwipeFavorite}
              onOpenActions={onOpenActions}
            />
          );
        })}
      </ul>
      {canLoadMore ? (
        <div className="flex justify-center p-3">
          <Button variant="steel" onClick={onLoadMore}>
            {t('timeline.loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
