import { useState } from 'react';
import { AlertCircle } from 'lucide-react';

const PALETTE_3D = [
  { front: 'linear-gradient(180deg, #e6b85c 0%, #9b732f 100%)', top: '#f7d98b', side: '#6e4e1c', glow: 'rgba(212, 168, 83, 0.35)' },
  { front: 'linear-gradient(180deg, #34d399 0%, #059669 100%)', top: '#6ee7b7', side: '#047857', glow: 'rgba(16, 185, 129, 0.32)' },
  { front: 'linear-gradient(180deg, #60a5fa 0%, #2563eb 100%)', top: '#93c5fd', side: '#1d4ed8', glow: 'rgba(59, 130, 246, 0.32)' },
  { front: 'linear-gradient(180deg, #a78bfa 0%, #7c3aed 100%)', top: '#c4b5fd', side: '#5b21b6', glow: 'rgba(139, 92, 246, 0.32)' },
  { front: 'linear-gradient(180deg, #fbbf24 0%, #d97706 100%)', top: '#fde68a', side: '#b45309', glow: 'rgba(245, 158, 11, 0.32)' },
];

function Pillar3DChart({ items = [], defaultAccent = 0, emptyText = 'No data yet.' }) {
  const [activeIdx, setActiveIdx] = useState(null);

  if (!items || items.length === 0) {
    return (
      <div className="flex-center" style={{ height: '210px', color: '#6b5b3e', flexDirection: 'column', gap: '10px', padding: '12px', textAlign: 'center' }}>
        <AlertCircle size={28} style={{ color: '#b45309' }} />
        <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{emptyText}</span>
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((it) => Number(it.value) || 0));
  const bestIdx = items.reduce((best, it, idx) => (it.value >= items[best].value ? idx : best), 0);
  const selectedIdx = activeIdx != null && items[activeIdx] ? activeIdx : bestIdx;
  const activeItem = items[selectedIdx];

  return (
    <div className="apple-3d-chart-stage">
      {/* Floating iOS Glass Pill Readout */}
      <div className="apple-3d-readout-row">
        <div className="apple-3d-readout-pill">
          <span className="apple-3d-readout-dot" />
          <span className="apple-3d-readout-label">{activeItem?.label}</span>
          <strong className="apple-3d-readout-val">{activeItem?.value ?? 0} Present</strong>
        </div>
      </div>

      {/* 3D Extruded Isometric Stage */}
      <div className="apple-3d-bars-stage">
        <div className="apple-3d-grid-lines" aria-hidden="true">
          <span /><span /><span />
        </div>
        <div className="apple-3d-floor-plane" aria-hidden="true" />

        <div className="apple-3d-bars-row">
          {items.map((item, idx) => {
            const val = Number(item.value) || 0;
            const pct = val <= 0 ? 6 : Math.max(14, Math.round((val / maxVal) * 100));
            const isSelected = idx === selectedIdx;
            const theme = PALETTE_3D[(defaultAccent + idx) % PALETTE_3D.length];

            return (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                className={`apple-3d-col-btn ${isSelected ? 'is-active' : ''}`}
                onClick={() => setActiveIdx(idx)}
                onMouseEnter={() => setActiveIdx(idx)}
                aria-label={`${item.label}: ${val} present`}
              >
                <span className="apple-3d-val-tag">{val}</span>

                <div className="apple-3d-pillar-wrap" style={{ height: `${pct}%` }}>
                  <div
                    className="apple-3d-pillar"
                    style={{
                      '--pillar-front': theme.front,
                      '--pillar-top': theme.top,
                      '--pillar-side': theme.side,
                      '--pillar-glow': theme.glow,
                    }}
                  >
                    <span className="apple-3d-face-top" />
                    <span className="apple-3d-face-front">
                      <i className="apple-3d-specular" />
                    </span>
                    <span className="apple-3d-face-side" />
                  </div>
                </div>

                <span className="apple-3d-shadow" style={{ '--pillar-glow': theme.glow }} />
                <span className="apple-3d-x-label" title={item.label}>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Apple3DWeeklyChart({ data = [] }) {
  const items = (data || []).map((d) => ({
    label: d.day || '—',
    value: Number(d.present) || 0,
  }));
  return <Pillar3DChart items={items} defaultAccent={0} emptyText="No weekly trend data yet." />;
}

export function Apple3DDepartmentChart({ departmentStats }) {
  const items = departmentStats
    ? Object.keys(departmentStats).map((dept) => {
        const val = departmentStats[dept];
        const countVal = val && typeof val === 'object'
          ? (val.present !== undefined ? val.present : (val.count !== undefined ? val.count : 0))
          : val;
        return { label: dept, value: Number(countVal) || 0 };
      })
    : [];

  return (
    <Pillar3DChart
      items={items}
      defaultAccent={1}
      emptyText="No department attendance marked yet today."
    />
  );
}
