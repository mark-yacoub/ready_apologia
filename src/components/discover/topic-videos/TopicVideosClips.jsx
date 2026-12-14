import { useEffect, useMemo, useRef, useState } from 'react';
import PlayAllButton from '../../reel/PlayAllButton.jsx';
import { openReel, preloadReel } from '../../reel/reelController.js';
import { onPopState, replaceUrl } from '../../../utils/url_history.js';
import { getWatchedSet, subscribeWatched } from '../../../utils/watchedVideos.js';
import {
  INITIAL_VISIBLE,
  PAGE_STEP,
  buildTopicReelItems,
  computeFilterCounts,
  computeTopicView,
  isDefaultTopicFilter,
  parseTopicFilters,
  serializeTopicFilters,
} from '../../../utils/topicVideos/view.js';

const DEFAULTS = { speaker: '', unwatched: false };
const base = import.meta.env.BASE_URL === '/' ? '' : String(import.meta.env.BASE_URL || '').replace(/\/$/, '');

const isPlainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

export default function TopicVideosClips({ ssr, totalCount, dataId }) {
  const [full, setFull] = useState(null);
  const [state, setState] = useState(DEFAULTS);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [watched, setWatched] = useState(() => new Set());

  useEffect(() => {
    setWatched(getWatchedSet());
    return subscribeWatched(setWatched);
  }, []);

  const speakers = (full || ssr).speakers || [];
  const resolvedTotal = full ? full.clips.length : totalCount;

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE);
    let data = ssr;
    const el = document.getElementById(dataId);
    if (el) {
      try {
        data = JSON.parse(el.textContent);
      } catch (err) {
        console.error('[TopicVideosClips] Failed to parse embedded clip payload:', err);
      }
    }
    setFull(data);
    const parsed = parseTopicFilters(window.location.search, {
      speakers: data.speakers,
    });
    setState(parsed);
  }, [dataId, ssr]);

  // Back/Forward between entries of this page that differ only in ?speaker= / ?unwatched= (no swap):
  // follow the URL. Same filter (e.g. closing the reel) keeps state so "Show more" stays expanded.
  useEffect(() => {
    if (!full) return undefined;
    const pagePath = window.location.pathname;
    return onPopState(() => {
      if (window.location.pathname !== pagePath) return; // Back to another page: Astro swaps this DOM
      const next = parseTopicFilters(window.location.search, { speakers: full.speakers });
      setState((prev) => (serializeTopicFilters(prev) === serializeTopicFilters(next) ? prev : next));
    });
  }, [full]);

  const data = full || ssr;

  const view = useMemo(() => computeTopicView(data.clips, state, watched), [data.clips, state, watched]);
  const filterCounts = useMemo(
    () => (full ? computeFilterCounts(data.clips, state, data.speakers, watched) : null),
    [full, data.clips, state, data.speakers, watched],
  );
  const speakerOptions = filterCounts ? filterCounts.speakerOptions : speakers;
  const watchedInScope = filterCounts ? filterCounts.watchedInScope : 0;

  const displayedTotal = full ? view.filtered.length : totalCount;

  const reelQueue = useMemo(
    () => (full ? buildTopicReelItems(view.filtered, { title: data.title, articleHref: data.articleHref, base }) : []),
    [full, view.filtered, data.title, data.articleHref],
  );
  const indexOf = useMemo(() => new Map(reelQueue.map((it, i) => [it.videoId, i])), [reelQueue]);

  const visibleClips = useMemo(
    () => view.filtered.slice(0, visibleCount),
    [view.filtered, visibleCount],
  );
  const remaining = Math.max(0, displayedTotal - visibleClips.length);

  const update = (next) => {
    setState(next);
    setVisibleCount(INITIAL_VISIBLE);
    replaceUrl(`${window.location.pathname}${serializeTopicFilters(next)}${window.location.hash}`);
  };

  const findCard = (videoId) => document.querySelector(`.dtv-list [data-video-id="${CSS.escape(videoId)}"]`)
    || document.querySelector('.dtv-more-btn')
    || document.querySelector('.dtv-bar');

  const playCard = (e, videoId) => {
    if (!full || !indexOf.has(videoId) || !isPlainClick(e)) return;
    e.preventDefault();
    openReel(reelQueue, indexOf.get(videoId), { opener: e.currentTarget, findCard });
  };

  return (
    <div className="dtv-clips">
      {(speakers.length > 1 || resolvedTotal > 0) && (
        <div className="dtv-filters">
          <div className="dtv-filters__row">
            {speakers.length > 1 && (
              <label className="dtv-select-box dtv-select-box--speaker">
                <span className="dtv-select-box__k">Speaker</span>
                <select
                  aria-label="Filter by speaker"
                  value={state.speaker}
                  onChange={(e) => update({ ...state, speaker: e.target.value })}
                >
                  <option value="">All speakers ({speakerOptions.length})</option>
                  {speakerOptions.map((sp) => (
                    <option key={sp.k} value={sp.k}>
                      {sp.n} ({sp.c})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              className="dtv-toggle-pill"
              aria-pressed={Boolean(state.unwatched)}
              onClick={() => update({ ...state, unwatched: !state.unwatched })}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6L9 17l-5-5" />
              </svg>
              <span>Hide watched</span>
              {watchedInScope > 0 && <span className="dtv-toggle-pill__n">{watchedInScope}</span>}
            </button>
          </div>
        </div>
      )}

      <div className="dtv-bar">
        <p className="dtv-count" aria-live="polite">
          {displayedTotal} {displayedTotal === 1 ? 'clip' : 'clips'}
        </p>
        <div className="dtv-play-all-slot" data-count={reelQueue.length}>
          {full && (
            <PlayAllButton
              items={reelQueue}
              label="Play all"
              minItems={2}
              findCard={findCard}
              className="dtv-play-all"
            />
          )}
        </div>
      </div>

      {visibleClips.length > 0 ? (
        <>
          <ul className="dtv-list">
            {visibleClips.map((clip) => (
              <ClipCard key={clip.v} clip={clip} onPlay={playCard} isWatched={watched.has(clip.v)} />
            ))}
          </ul>

          {remaining > 0 && (
            <div className="dtv-more-wrap">
              <button
                type="button"
                className="dtv-more-btn"
                onClick={() => setVisibleCount((n) => n + PAGE_STEP)}
              >
                Show more clips ({Math.min(PAGE_STEP, remaining)} of {remaining} remaining)
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="dtv-empty">
          {state.unwatched && watchedInScope > 0 ? (
            <>
              You have watched every clip in this list.{' '}
              <button type="button" className="dtv-link-btn" onClick={() => update({ ...state, unwatched: false })}>
                Show watched
              </button>
              {Boolean(state.speaker) && (
                <>
                  {' '}
                  <button type="button" className="dtv-link-btn" onClick={() => update(DEFAULTS)}>
                    Reset filters
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              No clips match this filter.{' '}
              {!isDefaultTopicFilter(state) && (
                <button type="button" className="dtv-link-btn" onClick={() => update(DEFAULTS)}>
                  Reset filters
                </button>
              )}
            </>
          )}
        </p>
      )}
    </div>
  );
}

function ClipCard({ clip, onPlay, isWatched }) {
  const hasFooter = (clip.sp && clip.sp.length > 0) || clip.o || (clip.vs && clip.vs.length > 0);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const summaryRef = useRef(null);

  useEffect(() => {
    if (expanded) return undefined;
    const el = summaryRef.current;
    if (!el) return undefined;
    const check = () => {
      setCanExpand(el.scrollHeight > el.clientHeight + 2);
    };
    check();
    // Public Sans loads async; a clamped box keeps its height when the font swaps, so ResizeObserver
    // never fires. Re-measure once fonts are ready.
    let cancelled = false;
    document.fonts?.ready?.then(() => { if (!cancelled) check(); });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(check);
      ro.observe(el);
      return () => { cancelled = true; ro.disconnect(); };
    }
    window.addEventListener('resize', check);
    return () => { cancelled = true; window.removeEventListener('resize', check); };
  }, [clip.s, expanded]);

  const showToggle = expanded || canExpand;
  const cardClass = [
    'dtv-card',
    isWatched ? 'dtv-card--watched' : '',
    expanded ? 'dtv-card--expanded' : '',
  ].filter(Boolean).join(' ');

  return (
    <li className={cardClass} data-video-id={clip.v} data-watched={isWatched ? 'true' : undefined}>
      <div className="dtv-card__main">
        <a
          className="dtv-card__thumb"
          href={`https://www.youtube.com/shorts/${clip.v}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Play video"
          onPointerDown={preloadReel}
          onClick={(e) => onPlay(e, clip.v)}
        >
          <img
            src={`https://i.ytimg.com/vi/${clip.v}/mqdefault.jpg`}
            alt=""
            width="320"
            height="180"
            loading="lazy"
            decoding="async"
          />
          <span className="dtv-card__play" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.5v13a1 1 0 001.5.86l10.5-6.5a1 1 0 000-1.72L9.5 4.64A1 1 0 008 5.5z" />
            </svg>
          </span>
        </a>
        <div className="dtv-card__body">
          <a
            className="dtv-card__summary-link"
            href={`https://www.youtube.com/shorts/${clip.v}`}
            target="_blank"
            rel="noopener noreferrer"
            onPointerDown={preloadReel}
            onClick={(e) => onPlay(e, clip.v)}
          >
            <span
              ref={summaryRef}
              className={expanded ? 'dtv-card__summary dtv-card__summary--expanded' : 'dtv-card__summary'}
            >
              {clip.s}
            </span>
          </a>
          {showToggle && (
            <button
              type="button"
              className="dtv-summary-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
            >
              <span>{expanded ? 'Show less' : 'Read more'}</span>
              <svg
                className="dtv-summary-toggle__chev"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {(hasFooter || isWatched) && (
        <div className="dtv-card__meta">
          {isWatched && (
            <span className="dtv-watched-badge">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6L9 17l-5-5" />
              </svg>
              <span>Watched</span>
            </span>
          )}
          {clip.sp && clip.sp.length > 0 && (
            <span className="dtv-card__credits">
              {clip.sp.map(([pageSlug, name, filterKey], i) => (
                <span key={`${filterKey || name}-${i}`}>
                  {i > 0 ? ',\u00a0' : ''}
                  {pageSlug ? (
                    <a href={`${base}/apologists/${pageSlug}`} data-astro-prefetch="false">
                      {name}
                    </a>
                  ) : (
                    <span>{name}</span>
                  )}
                </span>
              ))}
            </span>
          )}

          {clip.o && (
            <a className="dtv-card__full" href={clip.o} target="_blank" rel="noopener noreferrer">
              Full video ↗
            </a>
          )}

          {clip.vs && clip.vs.length > 0 && (
            <div className="dtv-card__verses">
              {clip.vs.map(([label, href]) => (
                <a
                  key={href}
                  className="dtv-verse-chip"
                  href={href}
                  data-astro-prefetch="false"
                >
                  {label}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
