import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ScanFace,
  UserCheck,
  UserX,
  AlertTriangle,
  CheckCircle2,
  ArrowRightLeft,
  RefreshCw,
  ChevronRight,
} from 'lucide-react';
import { getApiBaseUrl } from '../utils/platform';
import UserAvatar from './common/UserAvatar';
import { useDesktopSplit } from '../hooks/useDesktopSplit';

const API_BASE_URL = getApiBaseUrl();

const STATUS_TABS = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'REASSIGNED', label: 'Reassigned' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'ALL', label: 'All' },
];

const REVIEW_STATUS_BADGES = {
  PENDING: { label: 'Pending', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  CONFIRMED: { label: 'Confirmed', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  REASSIGNED: { label: 'Reassigned', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  REJECTED: { label: 'Rejected', bg: '#fef2f2', color: '#dc2626', border: '#fecaca' },
};

const DEMO_REVIEWS = [
  {
    id: 1,
    candidate_student_id: 104,
    candidate_roll: '2023CSE08',
    candidate_name: 'Riya Gupta',
    similarity_score: 0.46,
    date: '2026-11-28',
    session_time: 'Period 1',
    subject_name: 'Internet of Things',
    status: 'PENDING',
  },
];

export default function LowConfidenceReviewQueue({
  token,
  isDemoMode = false,
  playCyberSound = () => {},
  reviewsData = [],
  hasLoadedData = false,
  onReviewsChange = null,
  routeView = null,
  setRouteView = null,
  onCloseSubView = null,
}) {
  const [localReviews, setLocalReviews] = useState(Array.isArray(reviewsData) ? reviewsData : []);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [showReassignForm, setShowReassignForm] = useState(false);
  const [reassignRoll, setReassignRoll] = useState('');
  const [reassignComment, setReassignComment] = useState('');
  const [isSubmittingReassign, setIsSubmittingReassign] = useState(false);
  const [resolvingId, setResolvingId] = useState(null);

  const isSandbox = isDemoMode || token === 'guest-demo-token';
  const reviews = isSandbox
    ? DEMO_REVIEWS
    : (Array.isArray(reviewsData) && (hasLoadedData || reviewsData.length > 0) ? reviewsData : localReviews);

  const reviewsCountRef = useRef(reviews.length);
  useEffect(() => {
    reviewsCountRef.current = reviews.length;
  }, [reviews.length]);

  const fetchQueue = useCallback(async ({ showSpinner = false } = {}) => {
    if (!token || isSandbox) return;

    const shouldSpin = showSpinner && reviewsCountRef.current === 0 && !hasLoadedData;
    if (shouldSpin) setIsLoading(true);
    setErrorMsg('');

    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(`${API_BASE_URL}/review-queue?status=ALL`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Queue fetch failed (${res.status})`);
      const data = await res.json();
      const normalized = Array.isArray(data) ? data : [];
      setLocalReviews(normalized);
      if (onReviewsChange) onReviewsChange(normalized);
    } catch (err) {
      if (err?.name === 'AbortError') {
        setErrorMsg('Server took too long to respond. Tap Refresh to retry.');
      } else if (reviewsCountRef.current === 0) {
        setErrorMsg(err.message || 'Error loading face match review queue.');
      }
    } finally {
      clearTimeout(timerId);
      setIsLoading(false);
    }
  }, [token, isSandbox, hasLoadedData, onReviewsChange]);

  useEffect(() => {
    if (!token || isSandbox) return undefined;
    const t = setTimeout(() => {
      fetchQueue({ showSpinner: !hasLoadedData });
    }, 0);
    return () => clearTimeout(t);
  }, [fetchQueue, hasLoadedData, token, isSandbox]);

  // 0ms client-side tab filtering over cached/prefetched queue
  const filteredReviews = useMemo(() => {
    if (statusFilter === 'ALL') return reviews;
    return reviews.filter(r => String(r.status || 'PENDING').toUpperCase() === statusFilter);
  }, [reviews, statusFilter]);

  const isDesktopSplit = useDesktopSplit();
  const explicitSelectedItem = useMemo(() => {
    if (!routeView || routeView.mode !== 'detail' || routeView.id == null) return null;
    const found = reviews.find(r => String(r.id) === String(routeView.id));
    return found || routeView.item || null;
  }, [routeView, reviews]);

  const selectedItem =
    explicitSelectedItem ||
    (isDesktopSplit && filteredReviews.length > 0 ? filteredReviews[0] : null);

  const closeDetail = () => {
    setShowReassignForm(false);
    setReassignRoll('');
    setReassignComment('');
    if (onCloseSubView) onCloseSubView();
    else if (setRouteView) setRouteView(null);
  };

  const applyLocalUpdate = (updatedItem) => {
    const nextList = reviews.map(r => (String(r.id) === String(updatedItem.id) ? updatedItem : r));
    setLocalReviews(nextList);
    if (onReviewsChange) onReviewsChange(nextList);
  };

  const handleResolve = async (reviewId, action, comment = '') => {
    if (isSandbox) {
      playCyberSound(action === 'CONFIRM' ? 'success' : 'click');
      setSuccessMsg(`Sandbox preview: Match ${action.toLowerCase()}ed.`);
      closeDetail();
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }
    setResolvingId(reviewId);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/review-queue/${reviewId}/resolve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action, comment }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Resolution failed.');
      }
      const updated = await res.json().catch(() => null);
      if (updated && updated.id) applyLocalUpdate(updated);
      playCyberSound(action === 'CONFIRM' ? 'success' : 'click');
      setSuccessMsg(
        action === 'CONFIRM'
          ? 'Match confirmed and attendance marked.'
          : 'Detection rejected as false match.'
      );
      fetchQueue({ showSpinner: false });
      setTimeout(() => setSuccessMsg(''), 3500);
      closeDetail();
    } catch (err) {
      setErrorMsg(err.message);
      playCyberSound('error');
    } finally {
      setResolvingId(null);
    }
  };

  const handleReassignSubmit = async (e) => {
    e.preventDefault();
    if (!selectedItem || !reassignRoll.trim()) {
      setErrorMsg('Target student roll number is required.');
      return;
    }
    if (isSandbox) {
      playCyberSound('success');
      setSuccessMsg(`Sandbox preview: Reassigned to roll ${reassignRoll.trim()}.`);
      closeDetail();
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }
    setIsSubmittingReassign(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/review-queue/${selectedItem.id}/resolve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'REASSIGN',
          reassign_to_roll: reassignRoll.trim(),
          comment: reassignComment.trim(),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Reassignment failed.');
      }
      const updated = await res.json().catch(() => null);
      if (updated && updated.id) applyLocalUpdate(updated);
      playCyberSound('success');
      setSuccessMsg(`Attendance reassigned to roll ${reassignRoll.trim()}.`);
      fetchQueue({ showSpinner: false });
      setTimeout(() => setSuccessMsg(''), 3500);
      closeDetail();
    } catch (err) {
      setErrorMsg(err.message);
      playCyberSound('error');
    } finally {
      setIsSubmittingReassign(false);
    }
  };

  /* ===== DEDICATED PAGE: FACE MATCH DETAIL & CONTROLS ===== */
  let detailViewContent = null;
  if (routeView?.mode === 'detail' || selectedItem) {
    if (!selectedItem) {
      detailViewContent = (
        <div className="golden-os-page-bottom-safe" style={{ width: '100%' }}>
          <div className="golden-os-window">
            <div className="golden-os-body" style={{ alignItems: 'center', textAlign: 'center', padding: '26px', gap: '12px' }}>
              <ScanFace size={26} style={{ color: '#8c7a5b' }} />
              <div style={{ fontWeight: 700, color: '#2b2112' }}>Match record not found or already cleared.</div>
              <button type="button" onClick={closeDetail} className="golden-os-feedback-filter-btn" style={{ padding: '8px 16px', borderRadius: '10px' }}>
                Back to Review Queue
              </button>
            </div>
          </div>
        </div>
      );
    } else {

    const pct = Math.round((selectedItem.similarity_score || 0) * 100);
    const st = String(selectedItem.status || 'PENDING').toUpperCase();
    const stColor = st === 'CONFIRMED' ? '#047857' : st === 'REASSIGNED' ? '#6d28d9' : st === 'REJECTED' ? '#b91c1c' : '#b45309';
    const isResolving = resolvingId === selectedItem.id;

    detailViewContent = (
      <div className="golden-os-page-bottom-safe" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {errorMsg && (
              <div role="alert" className="feedback-banner error">
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{errorMsg}</span>
              </div>
            )}

            <div className="golden-os-form-section" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                <UserAvatar user={{ id: selectedItem.candidate_student_id, roll: selectedItem.candidate_roll, name: selectedItem.candidate_name }} name={selectedItem.candidate_name} fallback="FM" size={46} style={{ fontSize: '0.96rem' }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#785927', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {pct}% Similarity Match · {st}
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#25231f', marginTop: '2px', overflowWrap: 'anywhere' }}>
                    {selectedItem.candidate_name}
                  </div>
                </div>
              </div>
            </div>

            <div className="golden-os-form-section" style={{ gap: '8px' }}>
              <div className="golden-os-form-section-title">Detection Metadata</div>
              {[
                { label: 'Roll Number', value: selectedItem.candidate_roll || 'N/A' },
                { label: 'Date', value: selectedItem.date || 'N/A' },
                ...(selectedItem.session_time ? [{ label: 'Session / Period', value: selectedItem.session_time }] : []),
                ...(selectedItem.subject_name ? [{ label: 'Subject', value: selectedItem.subject_name }] : []),
                { label: 'Confidence Score', value: `${pct}%` },
                { label: 'Queue Status', value: st, color: stColor },
                ...(selectedItem.reviewed_by ? [{ label: 'Reviewed By', value: selectedItem.reviewed_by }] : []),
              ].map((row, idx, arr) => (
                <div
                  key={row.label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '6px 0',
                    borderBottom: idx < arr.length - 1 ? '1px solid #f2ead9' : 'none',
                    fontSize: '0.84rem',
                  }}
                >
                  <span style={{ color: '#6b5b3e', fontWeight: 600 }}>{row.label}</span>
                  <span style={{ color: row.color || '#25231f', fontWeight: 700, textAlign: 'right' }}>{row.value}</span>
                </div>
              ))}

              {selectedItem.reviewer_comment && (
                <div style={{ marginTop: '4px', padding: '10px 12px', background: '#faf8f2', borderRadius: '10px', border: '1px solid #ede4d2', fontSize: '0.82rem', color: '#3b3324' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#785927', textTransform: 'uppercase', marginBottom: '2px' }}>
                    Reviewer Note
                  </div>
                  {selectedItem.reviewer_comment}
                </div>
              )}
            </div>

            {st === 'PENDING' ? (
              <div className="golden-os-form-section" style={{ gap: '12px' }}>
                <div className="golden-os-form-section-title">Review Controls</div>

                {!showReassignForm ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div className="golden-os-action-row">
                      <button
                        type="button"
                        disabled={isResolving}
                        onClick={() => handleResolve(selectedItem.id, 'CONFIRM', 'Confirmed visually by staff')}
                        className="golden-apple-btn-emerald"
                        style={{
                          padding: '11px 12px',
                          borderRadius: '11px',
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          cursor: isResolving ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                        }}
                      >
                        <UserCheck size={15} />
                        <span>{isResolving ? 'Saving...' : 'Confirm'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isResolving}
                        onClick={() => handleResolve(selectedItem.id, 'REJECT', 'Rejected: false face detection')}
                        className="golden-apple-btn-danger"
                        style={{
                          padding: '11px 12px',
                          borderRadius: '11px',
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          cursor: isResolving ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                        }}
                      >
                        <UserX size={15} />
                        <span>Reject</span>
                      </button>
                    </div>

                    <div className="golden-os-action-row">
                      <button
                        type="button"
                        disabled={isResolving}
                        onClick={() => {
                          playCyberSound('click');
                          setReassignRoll('');
                          setReassignComment('');
                          setShowReassignForm(true);
                        }}
                        title="Reassign to Another Student"
                        className="golden-os-primary-action"
                        style={{ justifyContent: 'center', padding: '11px 10px', fontSize: '0.82rem', fontWeight: 700, borderRadius: '11px' }}
                      >
                        <ArrowRightLeft size={14} />
                        <span>Reassign</span>
                      </button>

                      <button
                        type="button"
                        onClick={closeDetail}
                        className="golden-os-feedback-filter-btn"
                        style={{ padding: '11px 12px', borderRadius: '11px', fontSize: '0.84rem' }}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleReassignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label className="golden-os-field-label">Target Student Roll Number *</label>
                      <input
                        type="text"
                        required
                        className="golden-os-input"
                        placeholder="e.g. 2365"
                        value={reassignRoll}
                        onChange={e => setReassignRoll(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="golden-os-field-label">Reason / Note</label>
                      <textarea
                        rows={2}
                        className="golden-os-input"
                        placeholder="Optional verification note..."
                        value={reassignComment}
                        onChange={e => setReassignComment(e.target.value)}
                        style={{ resize: 'vertical' }}
                      />
                    </div>
                    <div className="golden-os-action-row">
                      <button
                        type="button"
                        onClick={() => setShowReassignForm(false)}
                        className="golden-os-feedback-filter-btn"
                        style={{ padding: '10px 14px', borderRadius: '10px' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingReassign}
                        className="golden-os-action-pill"
                        style={{ padding: '10px 14px', borderRadius: '10px' }}
                      >
                        <span>{isSubmittingReassign ? 'Saving...' : 'Confirm Reassignment'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={closeDetail}
                  className="golden-os-feedback-filter-btn"
                  style={{ padding: '10px 18px', borderRadius: '10px' }}
                >
                  Done
                </button>
              </div>
            )}
      </div>
    );
    }
  }

  if (!isDesktopSplit && detailViewContent) {
    return detailViewContent;
  }

  /* ===== MAIN PAGE: CLEAN SINGLE-LINE FACE REVIEW DIRECTORY ===== */
  const listViewContent = (
    <div className="golden-os-page-bottom-safe" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Clean Filter Strip */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div className="golden-os-feedback-filters golden-os-mobile-hide" style={{ flex: 1, minWidth: 0 }}>
              {STATUS_TABS.map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    playCyberSound('click');
                    setStatusFilter(tab.key);
                  }}
                  className={`golden-os-feedback-filter-btn ${statusFilter === tab.key ? 'active' : ''}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {successMsg && (
            <div role="status" className="feedback-banner success">
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="feedback-banner error">
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{errorMsg}</span>
            </div>
          )}

          {filteredReviews.length === 0 ? (
            <div className="golden-os-inset-card" style={{ padding: '32px 16px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
              <ScanFace size={30} style={{ color: '#9c8b6e' }} />
              <span style={{ fontWeight: 700, color: '#2b2112', fontSize: '0.92rem' }}>
                {isLoading ? 'Loading face reviews...' : (statusFilter === 'PENDING' ? 'No pending face reviews' : 'No matching records')}
              </span>
            </div>
          ) : (
            <div className="monthly-register-card">
              <div className="monthly-register-table-wrap" data-no-swipe="true">
                <table className="monthly-register-table">
                  <thead>
                    <tr>
                      <th className="monthly-register-sticky col-roll">Roll</th>
                      <th className="monthly-register-sticky col-name">Student Name</th>
                      <th>Date</th>
                      <th>Slot</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReviews.map(item => {
                      const stKey = String(item.status || 'PENDING').toUpperCase();
                      const badge = REVIEW_STATUS_BADGES[stKey] || REVIEW_STATUS_BADGES.PENDING;
                      const isRowSelected = isDesktopSplit && selectedItem && String(selectedItem.id) === String(item.id);
                      const openReview = () => {
                        playCyberSound('click');
                        if (setRouteView) {
                          setRouteView({ mode: 'detail', id: item.id, item });
                        }
                      };
                      return (
                        <tr
                          key={item.id}
                          className={`monthly-register-row-clickable ${isRowSelected ? 'is-selected' : ''}`}
                          onClick={openReview}
                        >
                          <td className="monthly-register-sticky col-roll">{item.candidate_roll || '—'}</td>
                          <td className="monthly-register-sticky col-name">
                            <button
                              type="button"
                              className="monthly-register-name-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                openReview();
                              }}
                              title={item.candidate_name || 'Student'}
                            >
                              {item.candidate_name || 'Student'}
                            </button>
                          </td>
                          <td className="monthly-register-col-meta">{item.date || '—'}</td>
                          <td className="monthly-register-col-meta">{item.session_time || '—'}</td>
                          <td>
                            <span style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '999px',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                              whiteSpace: 'nowrap',
                            }}>
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
    </div>
  );

  if (isDesktopSplit) {
    return (
      <div className="desktop-split-view">
        <div className="desktop-split-left">
          {listViewContent}
        </div>
        <div className="desktop-split-right">
          {detailViewContent || (
            <div className="golden-os-window" style={{ padding: '36px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <ScanFace size={30} style={{ color: '#9c8b6e' }} />
              <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#2b2112' }}>Select a face match</div>
              <div style={{ fontSize: '0.82rem', color: '#6b5b3e', maxWidth: '300px' }}>
                Select any borderline detection on the left to inspect the photo and confirm, reassign, or reject.
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return listViewContent;
}
