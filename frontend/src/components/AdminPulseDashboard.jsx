import { useState, useEffect } from 'react';
import {
  Camera,
  FileText,
  History,
  Calendar,
  ChevronRight,
  Edit,
} from 'lucide-react';
import { disputeApi } from '../api/disputeApi.js';
import { buildApiUrl } from '../api/client.js';
import AppleIconBadge from './common/AppleIconBadge';

export default function AdminPulseDashboard({
  stats,
  onOpenScanner,
  onOpenManualAttendance,
  onNavigateTab,
  token,
  lang = 'en',
}) {
  const presentToday = stats?.total_present_today ?? 0;
  const absentToday = stats?.total_absent_today ?? 0;
  const totalStudents = stats?.total_students ?? (presentToday + absentToday);
  const attendanceRate = stats?.average_attendance_rate ?? (totalStudents > 0 ? Math.round((presentToday / totalStudents) * 100) : 0);

  const [pendingDisputesCount, setPendingDisputesCount] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_disputes_pending_count');
      return cached ? parseInt(cached, 10) : (stats?.pending_disputes ?? 0);
    } catch {
      return 0;
    }
  });

  const [borderlineMatchesCount, setBorderlineMatchesCount] = useState(() => {
    try {
      const cached = localStorage.getItem('cached_borderline_pending_count');
      return cached ? parseInt(cached, 10) : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (!token) return;
    let isMounted = true;

    const fetchLiveActionCounts = async () => {
      try {
        const res = await disputeApi.fetchDisputeQueue(token, 'PENDING');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && isMounted) {
            setPendingDisputesCount(data.length);
            try { localStorage.setItem('cached_disputes_pending_count', String(data.length)); } catch { /* ignore */ }
          }
        }
      } catch {
        /* silent fallback */
      }

      try {
        const reviewUrl = buildApiUrl('/review-queue?status=PENDING');
        const res = await fetch(reviewUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && isMounted) {
            setBorderlineMatchesCount(data.length);
            try { localStorage.setItem('cached_borderline_pending_count', String(data.length)); } catch { /* ignore */ }
          }
        }
      } catch {
        /* silent fallback */
      }
    };

    fetchLiveActionCounts();
    return () => { isMounted = false; };
  }, [token]);

  const priorityActions = [
    {
      key: 'disputes',
      label: lang === 'hi'
        ? `उपस्थिति आपत्तियां${pendingDisputesCount > 0 ? ` (${pendingDisputesCount})` : ''}`
        : `Attendance Disputes${pendingDisputesCount > 0 ? ` (${pendingDisputesCount})` : ''}`,
      icon: FileText,
      tone: 'red',
      highlight: pendingDisputesCount > 0,
      onClick: () => onNavigateTab && onNavigateTab('disputes'),
    },
    {
      key: 'face-review',
      label: lang === 'hi'
        ? `बॉर्डरलाइन चेहरे समीक्षा${borderlineMatchesCount > 0 ? ` (${borderlineMatchesCount})` : ''}`
        : `Borderline Face Matches${borderlineMatchesCount > 0 ? ` (${borderlineMatchesCount})` : ''}`,
      icon: Camera,
      tone: 'orange',
      highlight: borderlineMatchesCount > 0,
      onClick: () => onNavigateTab && onNavigateTab('face-review'),
    },
    {
      key: 'session-history',
      label: lang === 'hi' ? 'क्लास सेशन इतिहास' : 'Class Session History',
      icon: History,
      tone: 'indigo',
      highlight: false,
      onClick: () => onNavigateTab && onNavigateTab('session-history'),
    },
    {
      key: 'broadcast',
      label: lang === 'hi' ? 'कैंपस सूचनाएं एवं नोटिस' : 'Campus Broadcasts & Notices',
      icon: Calendar,
      tone: 'blue',
      highlight: false,
      onClick: () => onNavigateTab && onNavigateTab('broadcast'),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* 1. Compact Golden Gate Hero Summary & Session Launcher */}
      <div className="golden-os-window">
        <div className="golden-os-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#25231f' }}>
              {lang === 'hi' ? 'आज की उपस्थिति' : "Today's Attendance"}
            </h2>
            <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#785927', whiteSpace: 'nowrap' }}>
              {new Date().toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
            </span>
          </div>

          <div
            className="golden-os-inset-card"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '4px',
              textAlign: 'center',
              padding: '7px 6px',
            }}
          >
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#047857', lineHeight: 1.2 }}>{presentToday}</div>
              <div style={{ fontSize: '0.66rem', color: '#6b5b3e', fontWeight: 700 }}>{lang === 'hi' ? 'उपस्थित' : 'Present'}</div>
            </div>
            <div style={{ borderLeft: '1px solid #eadfcb', borderRight: '1px solid #eadfcb' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#b91c1c', lineHeight: 1.2 }}>{absentToday}</div>
              <div style={{ fontSize: '0.66rem', color: '#6b5b3e', fontWeight: 700 }}>{lang === 'hi' ? 'अनुपस्थित' : 'Absent'}</div>
            </div>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#684c20', lineHeight: 1.2 }}>{attendanceRate}%</div>
              <div style={{ fontSize: '0.66rem', color: '#6b5b3e', fontWeight: 700 }}>{lang === 'hi' ? 'उपस्थिति दर' : 'Rate'}</div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'nowrap' }}>
            <button
              type="button"
              onClick={() => (onNavigateTab ? onNavigateTab('attendance') : onOpenScanner?.())}
              className="golden-os-primary-action"
              style={{
                flex: '1 1 0',
                minWidth: 0,
                padding: '8px 11px',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
              }}
            >
              <Camera size={14} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {lang === 'hi' ? 'उपस्थिति सत्र शुरू करें' : 'Start Attendance Session'}
              </span>
            </button>

            {onOpenManualAttendance && (
              <button
                type="button"
                onClick={onOpenManualAttendance}
                className="golden-os-feedback-filter-btn"
                style={{
                  padding: '8px 11px',
                  borderRadius: '10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.78rem',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <Edit size={13} />
                <span>Manual</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Priority Action Required Queue (Crisp Single-Line Golden Gate List) */}
      <div className="golden-os-list-shell">
        <div className="golden-os-list-head">
          <span>{lang === 'hi' ? 'त्वरित कार्रवाई केंद्र' : 'Action Required'}</span>
        </div>
        {priorityActions.map((item) => {
          const RowIcon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              className="golden-os-list-row"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                <AppleIconBadge icon={RowIcon} tone={item.tone || 'blue'} size={36} iconSize={17} />
                <div style={{ minWidth: 0, flex: 1, fontSize: '0.9rem', fontWeight: 700, color: '#25231f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.label}
                </div>
              </div>
              <ChevronRight size={17} style={{ color: '#8f7b58', flexShrink: 0 }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
