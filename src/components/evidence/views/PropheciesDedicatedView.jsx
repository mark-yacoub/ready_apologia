import React, { useState, useMemo, useEffect, useLayoutEffect, useCallback } from 'react';
import booksMeta from '../../../data/books_meta.json' with { type: 'json' };
import { formatBookName } from '../../../utils/evidenceHelpers.js';
import { getAncientJudaismCount, getCenturyCount } from '../../../utils/evidenceCounters.js';
import ScrollableTrack from '../../ScrollableTrack.jsx';
import { SourceBlock } from '../SourceBlock.jsx';
import { ProphecyCard } from '../ProphecyCard.jsx';
import { replaceUrl } from '../../../utils/url_history.js';

export const PropheciesDedicatedView = ({ prophecies = [], ancientJudaism = null, verseTexts = {}, evidenceId = 'prophecies' }) => {
  // Initialize deterministically for SSR; sync window.location.hash after hydration.
  const [activeTab, setActiveTab] = useState('Ranked');
  const [activeFilter, setActiveFilter] = useState('All');
  const [targetedId, setTargetedId] = useState(null);
  const [targetAjQuoteId, setTargetAjQuoteId] = useState(null);

  const ajCount = useMemo(() => getAncientJudaismCount(ancientJudaism), [ancientJudaism]);

  const sortedProphecies = useMemo(() => {
    return [...prophecies].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  }, [prophecies]);

  const prophecyIdSet = useMemo(() => new Set(prophecies.map(p => p.id).filter(Boolean)), [prophecies]);

  const ajQuoteIdSet = useMemo(() => {
    const ids = new Set();
    Object.values(ancientJudaism || {}).forEach((corpora) => {
      Object.values(corpora || {}).forEach((corpus) => {
        Object.values(corpus?.works || {}).forEach((work) => {
          (work?.quotes || []).forEach((q) => {
            if (q?.quote_id) ids.add(q.quote_id);
          });
        });
      });
    });
    return ids;
  }, [ancientJudaism]);

  // Deterministic scroll once target DOM element has committed (no fragile 60ms timeout)
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const domId = targetedId || (targetAjQuoteId ? `aj-${targetAjQuoteId}` : null);
    if (!domId) return;
    const el = document.getElementById(domId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [targetedId, targetAjQuoteId, activeTab, activeFilter]);

  // Auto-clear target highlight after a few seconds
  useEffect(() => {
    if (!targetedId && !targetAjQuoteId) return undefined;
    const timer = window.setTimeout(() => {
      setTargetedId(null);
      setTargetAjQuoteId(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [targetedId, targetAjQuoteId]);

  const applyHash = useCallback(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const rawHash = window.location.hash.slice(1);
    const decoded = decodeURIComponent(rawHash);
    if (decoded === 'ancient-judaism' || decoded === 'judaism') {
      if (ajCount > 0) {
        setActiveTab('Ancient Judaism');
        setActiveFilter('All');
        setTargetedId(null);
        setTargetAjQuoteId(null);
      }
      return;
    }
    if (decoded.startsWith('aj-') && ajQuoteIdSet.has(decoded.slice(3))) {
      setActiveTab('Ancient Judaism');
      setActiveFilter('All');
      setTargetedId(null);
      setTargetAjQuoteId(decoded.slice(3));
      return;
    }
    if (prophecyIdSet.has(decoded)) {
      setActiveTab('Ranked');
      setActiveFilter('All');
      setTargetAjQuoteId(null);
      setTargetedId(decoded);
      return;
    }
    if (rawHash.includes('::')) {
      const parts = rawHash.split('::');
      const tab = decodeURIComponent(parts[0] || '');
      const filter = decodeURIComponent(parts.slice(1).join('::') || '');
      if (['Ranked', 'Category', 'Book', 'Ancient Judaism'].includes(tab)) {
        setActiveTab(tab);
        setActiveFilter(filter || 'All');
        setTargetedId(null);
        setTargetAjQuoteId(null);
      }
    }
  }, [ajCount, ajQuoteIdSet, prophecyIdSet]);

  useEffect(() => {
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [applyHash]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setActiveFilter('All');
    setTargetedId(null);
    setTargetAjQuoteId(null);
    if (typeof window !== 'undefined') {
      if (tab === 'Ancient Judaism') {
        replaceUrl('#ancient-judaism');
      } else {
        replaceUrl(`#${encodeURIComponent(tab)}::All`);
      }
    }
  };

  const handleFilterChange = (filter) => {
    setActiveFilter(filter);
    setTargetedId(null);
    setTargetAjQuoteId(null);
    if (typeof window !== 'undefined') {
      replaceUrl(`#${encodeURIComponent(activeTab)}::${encodeURIComponent(filter)}`);
    }
  };

  const handleOpenAncientJudaism = useCallback((quoteId = null) => {
    if (ajCount <= 0) return;
    setActiveTab('Ancient Judaism');
    setActiveFilter('All');
    setTargetedId(null);
    const validId = quoteId && ajQuoteIdSet.has(quoteId) ? quoteId : null;
    setTargetAjQuoteId(validId);
    if (typeof window !== 'undefined') {
      if (validId) {
        replaceUrl(`#aj-${encodeURIComponent(validId)}`);
      } else {
        replaceUrl('#ancient-judaism');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [ajCount, ajQuoteIdSet]);

  const categories = useMemo(() => {
    return [...new Set(sortedProphecies.map(p => p.category).filter(Boolean))];
  }, [sortedProphecies]);

  const typesList = useMemo(() => {
    return [...new Set(sortedProphecies.map(p => p.type).filter(Boolean))];
  }, [sortedProphecies]);

  const { booksMap, bookIds } = useMemo(() => {
    const map = new Map();
    sortedProphecies.forEach(p => {
      const otBookId = p.ot_verses?.[0]?.split('_')[0];
      if (otBookId) {
        if (!map.has(otBookId)) map.set(otBookId, []);
        map.get(otBookId).push(p);
      }
    });

    const ids = Array.from(map.keys()).sort((a, b) => {
      const idxA = booksMeta.ot.findIndex(x => x.id === a);
      const idxB = booksMeta.ot.findIndex(x => x.id === b);
      return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
    });

    return { booksMap: map, bookIds: ids };
  }, [sortedProphecies]);

  const ajEras = useMemo(() => Object.keys(ancientJudaism || {}), [ancientJudaism]);

  const availableFilters = useMemo(() => {
    if (activeTab === 'Ranked') {
      return [
        { id: 'All', label: `All (${sortedProphecies.length})` },
        ...typesList.map(t => ({
          id: t,
          label: `${t} (${sortedProphecies.filter(p => p.type === t).length})`,
        })),
      ];
    }
    if (activeTab === 'Category') {
      return [
        { id: 'All', label: `All (${sortedProphecies.length})` },
        ...categories.map(c => ({
          id: c,
          label: `${c} (${sortedProphecies.filter(p => p.category === c).length})`,
        })),
      ];
    }
    if (activeTab === 'Book') {
      return [
        { id: 'All', label: `All (${sortedProphecies.length})` },
        ...bookIds.map(b => ({
          id: b,
          label: `${formatBookName(b)} (${booksMap.get(b).length})`,
        })),
      ];
    }
    return [
      { id: 'All', label: `All (${ajCount})` },
      ...ajEras.map(e => ({
        id: e,
        label: `${e} (${getCenturyCount(ancientJudaism[e])})`,
      })),
    ];
  }, [activeTab, sortedProphecies, typesList, categories, bookIds, booksMap, ajCount, ajEras, ancientJudaism]);

  const renderCard = (p, idx) => (
    <ProphecyCard
      key={p.id || p.name || idx}
      prophecy={p}
      verseTexts={verseTexts}
      evidenceId={evidenceId}
      isTargeted={targetedId === p.id}
      onOpenAncientJudaism={ajCount > 0 ? handleOpenAncientJudaism : undefined}
    />
  );

  let feedContent = null;
  if (activeTab === 'Ranked') {
    const items = sortedProphecies.filter(p => activeFilter === 'All' || p.type === activeFilter);
    feedContent = (
      <div className="feed-category-block animate-fade-in">
        <h2 className="feed-category-title">
          {activeFilter === 'All' ? 'Strongest First (CUJ Ranked)' : activeFilter}{' '}
          <span className="item-count">({items.length})</span>
        </h2>
        <div className="prophecies-feed-list">
          {items.map((p, idx) => renderCard(p, idx))}
        </div>
      </div>
    );
  } else if (activeTab === 'Category') {
    const groups = categories.filter(c => activeFilter === 'All' || activeFilter === c);
    feedContent = groups.map(c => {
      const items = sortedProphecies.filter(p => p.category === c);
      if (!items.length) return null;
      return (
        <div key={c} className="feed-category-block animate-fade-in">
          <h2 className="feed-category-title">{c} <span className="item-count">({items.length})</span></h2>
          <div className="prophecies-feed-list">
            {items.map((p, idx) => renderCard(p, idx))}
          </div>
        </div>
      );
    });
  } else if (activeTab === 'Book') {
    const groups = bookIds.filter(b => activeFilter === 'All' || activeFilter === b);
    feedContent = groups.map(b => {
      const items = sortedProphecies.filter(p => p.ot_verses?.[0]?.split('_')[0] === b);
      if (!items.length) return null;
      return (
        <div key={b} className="feed-category-block animate-fade-in">
          <h2 className="feed-category-title">{formatBookName(b)} <span className="item-count">({items.length})</span></h2>
          <div className="prophecies-feed-list">
            {items.map((p, idx) => renderCard(p, idx))}
          </div>
        </div>
      );
    });
  } else if (activeTab === 'Ancient Judaism') {
    if (!ancientJudaism || ajCount === 0) {
      feedContent = <div className="empty-state">No Ancient Judaism data available.</div>;
    } else {
      feedContent = ajEras
        .filter(e => activeFilter === 'All' || activeFilter === e)
        .map(era => {
          const authors = ancientJudaism[era];
          const eraCount = getCenturyCount(authors);
          return (
            <div key={era} className="feed-category-block animate-fade-in">
              <h2 className="feed-category-title">{era} <span className="item-count">({eraCount})</span></h2>
              <div className="fathers-grid">
                {Object.keys(authors || {}).map(authorName => (
                  <SourceBlock
                    key={authorName}
                    sourceName={authorName}
                    sData={authors[authorName]}
                    autoExpandQuoteId={targetAjQuoteId}
                  />
                ))}
              </div>
            </div>
          );
        });
    }
  }

  return (
    <div className="dedicated-evidence-view">
      <ScrollableTrack containerClass="master-tabs-container" activeTrigger={activeTab}>
        <button id="ranked" className={`master-tab ${activeTab === 'Ranked' ? 'active' : ''}`} onClick={() => handleTabChange('Ranked')}>
          Strongest First <span className="tab-count">({sortedProphecies.length})</span>
        </button>
        <button id="category" className={`master-tab ${activeTab === 'Category' ? 'active' : ''}`} onClick={() => handleTabChange('Category')}>
          By Category
        </button>
        <button id="book" className={`master-tab ${activeTab === 'Book' ? 'active' : ''}`} onClick={() => handleTabChange('Book')}>
          By Book
        </button>
        {ajCount > 0 && (
          <button id="ancient-judaism" className={`master-tab ${activeTab === 'Ancient Judaism' ? 'active' : ''}`} onClick={() => handleTabChange('Ancient Judaism')}>
            Ancient Judaism <span className="tab-count">({ajCount})</span>
          </button>
        )}
      </ScrollableTrack>
      <div className="scripture-feed-container">
        <div className="feed-controls-bar">
          <ScrollableTrack containerClass="pills-scroll-container" activeTrigger={`${activeTab}::${activeFilter}`}>
            {availableFilters.map(filter => (
              <button
                key={filter.id}
                className={`filter-pill ${activeFilter === filter.id ? 'active' : ''}`}
                onClick={() => handleFilterChange(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </ScrollableTrack>
        </div>
        {activeTab !== 'Ancient Judaism' &&
          evidenceObj?.directionToLlm?.type_definitions?.['Direct Prediction'] &&
          evidenceObj?.directionToLlm?.type_definitions?.['Typological Fulfillment'] && (
            <p className="prophecies-type-legend">
              <strong>Direct Prediction:</strong> {evidenceObj.directionToLlm.type_definitions['Direct Prediction']}{' '}
              <strong>Typological Fulfillment:</strong> {evidenceObj.directionToLlm.type_definitions['Typological Fulfillment']}
            </p>
          )}
        <div className={`feed-content-area ${activeTab !== 'Ancient Judaism' ? 'prophecies-feed' : ''}`}>
          {feedContent}
        </div>
      </div>
    </div>
  );
};
