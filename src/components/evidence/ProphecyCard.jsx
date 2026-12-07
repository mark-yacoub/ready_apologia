import React from 'react';
import { formatBookName } from '../../utils/evidenceHelpers.js';
import { getBibleUrl } from '../../utils/urlFactory.js';

const ProphecyCard = ({ prophecy, verseTexts, isTargeted = false, onOpenAncientJudaism }) => {
  const otBookId = prophecy.ot_verses?.[0]?.split('_')[0];
  const bookName = otBookId ? formatBookName(otBookId) : '';
  const otText = (prophecy.ot_verses || []).map(vId => verseTexts[vId] || '').filter(Boolean).join(' ');
  const isDirect = prophecy.type === 'Direct Prediction';
  const hasDiscussion = !!(prophecy.scholarly_discussion?.critical_objection || prophecy.scholarly_discussion?.scholarly_evaluation);
  const ajWitnesses = prophecy.ancient_jewish_witness || [];
  const hasWitnesses = ajWitnesses.length > 0;
  const ecReading = prophecy.early_church_reading;
  const hasEcReading = !!(ecReading?.summary);

  return (
    <div id={prophecy.id || undefined} className={`prophecy-card${isTargeted ? ' prophecy-card-targeted' : ''}`}>
      <div className="prophecy-card-header">
        <div className="prophecy-header-top">
          <div className="prophecy-title-row">
            {prophecy.rank != null && <span className="prophecy-rank-pill">#{prophecy.rank}</span>}
            <h2 className="prophecy-title">{prophecy.name}</h2>
          </div>
          {prophecy.type && (
            <span className={`prophecy-type-badge ${isDirect ? 'is-direct' : 'is-typological'}`}>
              {prophecy.type}
            </span>
          )}
        </div>
        {(prophecy.mt_reference || prophecy.date) && (
          <p className="prophecy-date-meta">
            {prophecy.mt_reference && <strong>{prophecy.mt_reference}</strong>}
            {prophecy.mt_reference && prophecy.date && ' · '}
            {prophecy.date}
          </p>
        )}
        {prophecy.plain_english_hook && (
          <p className="prophecy-hook-summary">{prophecy.plain_english_hook}</p>
        )}
      </div>

      <div className="prophecy-card-body">
        <div className="prophecy-ot-pane">
          <h4 className="prophecy-pane-label">Old Testament Promise {bookName ? `(${bookName} · LXX)` : ''}</h4>
          <div className="prophecy-ot-text">{otText}</div>
          <div className="prophecy-ot-refs">
            {(prophecy.ot_verses || []).map((vId, i) => {
              const p = vId.split('_');
              const url = getBibleUrl({ book: p[0], chapter: p[1], verse: p.slice(2).join('_') });
              return (
                <a key={`${vId}-${i}`} href={url} className="verse-ref-link" onClick={(e) => {
                  e.stopPropagation();
                }}>
                  <span className="verse-ref-pill">{formatBookName(p[0])} {p[1]}:{p.slice(2).join('_')} <span className="ref-arrow">&gt;</span></span>
                </a>
              );
            })}
          </div>
        </div>

        <div className="prophecy-nt-pane">
          <h4 className="prophecy-pane-label">New Testament Fulfillment</h4>
          <div className="prophecy-nt-stack">
            {(prophecy.nt_fulfillments || []).map((nt, idx) => {
              const ntText = (nt.verses || []).map(vId => verseTexts[vId] || '').filter(Boolean).join(' ');
              return (
                <div key={idx} className="prophecy-nt-block">
                  {idx > 0 && <div className="prophecy-nt-divider" />}
                  <div className="prophecy-nt-text">{ntText}</div>
                  <div className="prophecy-nt-refs">
                    {(nt.verses || []).map((vId, i) => {
                      const p = vId.split('_');
                      const url = getBibleUrl({ book: p[0], chapter: p[1], verse: p.slice(2).join('_') });
                      return (
                        <a key={`${vId}-${i}`} href={url} className="verse-ref-link" onClick={(e) => {
                          e.stopPropagation();
                        }}>
                          <span className="verse-ref-pill">{formatBookName(p[0])} {p[1]}:{p.slice(2).join('_')} <span className="ref-arrow">&gt;</span></span>
                        </a>
                      );
                    })}
                  </div>
                  {nt.note && <div className="prophecy-nt-note">{nt.note}</div>}
                </div>
              );
            })}
          </div>
        </div>

        {(prophecy.textual_note || hasDiscussion || hasEcReading || hasWitnesses) && (
          <div className="prophecy-disclosures">
            {prophecy.textual_note && (
              <details className="prophecy-disclosure">
                <summary className="prophecy-disclosure-summary">
                  <span>Textual &amp; Manuscript Note (MT / LXX / DSS)</span>
                </summary>
                <div className="prophecy-disclosure-body">
                  <p>{prophecy.textual_note}</p>
                </div>
              </details>
            )}

            {hasDiscussion && (
              <details className="prophecy-disclosure">
                <summary className="prophecy-disclosure-summary">
                  <span>Objections &amp; Scholarly Response</span>
                </summary>
                <div className="prophecy-disclosure-body prophecy-discussion-grid">
                  {prophecy.scholarly_discussion?.critical_objection && (
                    <div className="prophecy-objection-box">
                      <span className="prophecy-sub-label">Strongest Objection</span>
                      <p>{prophecy.scholarly_discussion.critical_objection}</p>
                    </div>
                  )}
                  {prophecy.scholarly_discussion?.scholarly_evaluation && (
                    <div className="prophecy-evaluation-box">
                      <span className="prophecy-sub-label">Scholarly Evaluation</span>
                      <p>{prophecy.scholarly_discussion.scholarly_evaluation}</p>
                    </div>
                  )}
                </div>
              </details>
            )}

            {hasEcReading && (
              <details className="prophecy-disclosure">
                <summary className="prophecy-disclosure-summary">
                  <span>How the Early Church Read It</span>
                </summary>
                <div className="prophecy-disclosure-body">
                  <p>{ecReading.summary}</p>
                  {(ecReading.summary_sources || []).length > 0 && (
                    <p className="prophecy-ec-sources">
                      Also drawn on:{' '}
                      {ecReading.summary_sources.map((s, i) => (
                        <React.Fragment key={s.chunk_id ? `${s.chunk_id}-${i}` : i}>
                          {i > 0 ? '; ' : ''}
                          <a href={s.url} target="_blank" rel="noopener noreferrer">
                            {s.father}, {s.locator || s.work}
                          </a>
                        </React.Fragment>
                      ))}
                    </p>
                  )}
                  {(ecReading.quotes || []).map((q, i) => (
                    <figure className="prophecy-ec-quote" key={q.chunk_id ? `${q.chunk_id}-${i}` : i}>
                      <blockquote>{q.quote}</blockquote>
                      <figcaption>
                        {'— '}
                        {q.father}
                        {q.death_year != null ? ` (died c. AD ${q.death_year})` : q.written ? ` (written ${q.written})` : ''},{' '}
                        <a href={q.url} target="_blank" rel="noopener noreferrer">{q.locator || q.work}</a>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </details>
            )}

            {hasWitnesses && (
              <details className="prophecy-disclosure">
                <summary className="prophecy-disclosure-summary">
                  <span>Ancient Jewish Witnesses ({ajWitnesses.length})</span>
                </summary>
                <div className="prophecy-disclosure-body">
                  {ajWitnesses.length > 0 && (
                    <div className="prophecy-witness-group">
                      <div className="prophecy-witness-chips">
                        {ajWitnesses.map((w, i) => {
                          const label = typeof w === 'object' ? w.label : w;
                          const quoteId = typeof w === 'object' ? w.quote_id : null;
                          return onOpenAncientJudaism ? (
                            <button
                              key={quoteId || i}
                              type="button"
                              className="prophecy-witness-chip is-link"
                              onClick={() => onOpenAncientJudaism(quoteId)}
                              title="Jump directly to this source in the Ancient Judaism tab"
                            >
                              {label} &rarr;
                            </button>
                          ) : (
                            <span key={quoteId || i} className="prophecy-witness-chip">{label}</span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export { ProphecyCard };
