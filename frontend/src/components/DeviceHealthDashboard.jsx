import './campusAdmin.css';
import { useState, useEffect, useCallback } from 'react';
import {
  Monitor, Wifi, WifiOff,
  Plus, AlertTriangle, CheckCircle2,
  Clock, MapPin, Camera, Battery, Cpu, Copy, Check, Activity
} from 'lucide-react';
import { getApiBaseUrl } from '../utils/platform';
import { useDesktopSplit } from '../hooks/useDesktopSplit';

const API_BASE_URL = getApiBaseUrl();

const DEMO_DEVICES = [
  {
    id: 1,
    device_identifier: 'kiosk-main-gate-a',
    name: 'Main Entrance Facial Kiosk A',
    location: 'Academic Block A • Lobby',
    device_type: 'KIOSK',
    app_version: '2.4.1',
    is_online: true,
    status: 'ONLINE',
    camera_status: 'OK',
    network_latency_ms: 18,
    battery_level: null,
    pending_sync_count: 0,
    minutes_since_heartbeat: 1
  },
  {
    id: 2,
    device_identifier: 'tablet-cse-lab-2',
    name: 'CSE Lab 2 Checkpoint',
    location: 'Engineering Wing • Floor 2',
    device_type: 'TABLET',
    app_version: '2.4.1',
    is_online: true,
    status: 'ONLINE',
    camera_status: 'OK',
    network_latency_ms: 26,
    battery_level: 88,
    pending_sync_count: 0,
    minutes_since_heartbeat: 2
  },
  {
    id: 3,
    device_identifier: 'cctv-auditorium-north',
    name: 'Auditorium Edge Camera',
    location: 'Central Auditorium Gate',
    device_type: 'CCTV',
    app_version: '2.3.8',
    is_online: false,
    status: 'OFFLINE',
    camera_status: 'CHECK',
    network_latency_ms: null,
    battery_level: null,
    pending_sync_count: 4,
    minutes_since_heartbeat: 19
  }
];

export default function DeviceHealthDashboard({
  token,
  isDemoMode = false,
  playCyberSound = () => {},
  routeView: propRouteView,
  setRouteView: propSetRouteView
}) {
  const [localRouteView, setLocalRouteView] = useState(null);
  const routeView = propSetRouteView !== undefined ? propRouteView : localRouteView;
  const setRouteView = propSetRouteView !== undefined ? propSetRouteView : setLocalRouteView;
  const isDesktopSplit = useDesktopSplit();

  const [devices, setDevices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Register Form State
  const [registerFormData, setRegisterFormData] = useState({
    device_identifier: '',
    name: '',
    location: '',
    device_type: 'KIOSK',
    app_version: '2.4.1'
  });
  const [isRegistering, setIsRegistering] = useState(false);

  const isSandbox = isDemoMode || token === 'guest-demo-token';

  const fetchData = useCallback(async () => {
    if (!token) return;
    if (isSandbox) {
      const filtered = statusFilter === 'ALL'
        ? DEMO_DEVICES
        : DEMO_DEVICES.filter(d => d.status === statusFilter);
      setDevices(filtered);
      setSummary({
        total_devices: DEMO_DEVICES.length,
        online_count: DEMO_DEVICES.filter(d => d.is_online).length,
        offline_count: DEMO_DEVICES.filter(d => !d.is_online).length,
        healthy_cameras: DEMO_DEVICES.filter(d => d.camera_status === 'OK').length
      });
      setErrorMsg('');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const query = statusFilter === 'ALL' ? '' : `?status=${encodeURIComponent(statusFilter)}`;
      const [summaryResponse, listResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/devices/summary`, { headers }),
        fetch(`${API_BASE_URL}/devices${query}`, { headers })
      ]);
      if (!summaryResponse.ok || !listResponse.ok) throw new Error('Could not refresh devices.');
      const [totals, rows] = await Promise.all([summaryResponse.json(), listResponse.json()]);
      setSummary(totals);
      setDevices(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load device health telemetry.');
    } finally {
      setIsLoading(false);
    }
  }, [token, statusFilter, isSandbox]);

  useEffect(() => {
    let ignore = false;
    const run = async () => {
      if (!ignore) {
        await fetchData();
      }
    };
    run();
    const interval = setInterval(fetchData, 30000);
    return () => {
      ignore = true;
      clearInterval(interval);
    };
  }, [fetchData]);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!registerFormData.device_identifier.trim() || !registerFormData.name.trim()) {
      setErrorMsg('Identifier and Name are required.');
      return;
    }
    if (isSandbox) {
      playCyberSound('success');
      setSuccessMsg(`Sandbox preview: Kiosk "${registerFormData.name}" onboarded locally.`);
      setRegisterFormData({ device_identifier: '', name: '', location: '', device_type: 'KIOSK', app_version: '2.4.1' });
      setRouteView(null);
      setTimeout(() => setSuccessMsg(''), 4000);
      return;
    }

    setIsRegistering(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/devices/register`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(registerFormData)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Device registration failed.');
      }
      playCyberSound('success');
      setSuccessMsg(`Device "${registerFormData.name}" onboarded successfully.`);
      setRegisterFormData({
        device_identifier: '',
        name: '',
        location: '',
        device_type: 'KIOSK',
        app_version: '2.4.1'
      });
      setRouteView(null);
      fetchData();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.message);
      playCyberSound('error');
    } finally {
      setIsRegistering(false);
    }
  };

  const [isPinging, setIsPinging] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  const handleTestHeartbeat = async (device) => {
    if (!device) return;
    if (isSandbox) {
      playCyberSound('success');
      setSuccessMsg(`Heartbeat OK for "${device.name}".`);
      setTimeout(() => setSuccessMsg(''), 3500);
      return;
    }
    setIsPinging(true);
    setErrorMsg('');
    const t0 = performance.now();
    try {
      const res = await fetch(`${API_BASE_URL}/devices/heartbeat`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          device_identifier: device.device_identifier,
          status: 'ONLINE',
          camera_status: 'OK',
          network_latency_ms: Math.max(12, Math.round(performance.now() - t0)),
          pending_sync_count: 0,
          app_version: device.app_version || '2.4.1',
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Heartbeat test failed.');
      }
      playCyberSound('success');
      setSuccessMsg(`Live heartbeat verified for "${device.name}"!`);
      await fetchData();
      setTimeout(() => setSuccessMsg(''), 3500);
    } catch (err) {
      setErrorMsg(err.message || 'Could not reach heartbeat endpoint.');
      playCyberSound('error');
    } finally {
      setIsPinging(false);
    }
  };

  const handleCopyWebhook = (device) => {
    const snippet = `POST ${API_BASE_URL}/devices/heartbeat\nHeaders: Authorization: Bearer <TOKEN>, Content-Type: application/json\nBody: {"device_identifier":"${device.device_identifier}","status":"ONLINE","camera_status":"OK"}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(snippet).catch(() => {});
    }
    setCopiedEndpoint(true);
    playCyberSound('click');
    setTimeout(() => setCopiedEndpoint(false), 2400);
  };

  // ── SUBPAGE 1: ONBOARD NEW KIOSK ───────────────────────────────────────────
  let registerViewContent = null;
  if (routeView?.mode === 'register') {
    registerViewContent = (
      <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
            {errorMsg && (
              <div className="feedback-banner error" role="alert">
                <AlertTriangle size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="golden-os-form-section">
                <div className="golden-os-form-section-title">Kiosk Identity & Placement</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                  <div>
                    <label className="golden-os-field-label">Unique Device Identifier *</label>
                    <input
                      type="text"
                      required
                      className="golden-os-input"
                      placeholder="e.g. kiosk-north-gate-1"
                      value={registerFormData.device_identifier}
                      onChange={e => setRegisterFormData({ ...registerFormData, device_identifier: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="golden-os-field-label">Device Friendly Name *</label>
                    <input
                      type="text"
                      required
                      className="golden-os-input"
                      placeholder="e.g. Main Entrance Facial Kiosk A"
                      value={registerFormData.name}
                      onChange={e => setRegisterFormData({ ...registerFormData, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="golden-os-field-label">Device Type</label>
                    <select
                      className="golden-os-input"
                      value={registerFormData.device_type}
                      onChange={e => setRegisterFormData({ ...registerFormData, device_type: e.target.value })}
                    >
                      <option value="KIOSK">Stationary Kiosk</option>
                      <option value="MOBILE">Mobile Checkpoint</option>
                      <option value="CCTV">CCTV Edge Unit</option>
                      <option value="TABLET">Classroom Tablet</option>
                    </select>
                  </div>
                  <div>
                    <label className="golden-os-field-label">Campus Location</label>
                    <input
                      type="text"
                      className="golden-os-input"
                      placeholder="e.g. Block C, Floor 2"
                      value={registerFormData.location}
                      onChange={e => setRegisterFormData({ ...registerFormData, location: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="golden-os-action-row">
                <button
                  type="button"
                  onClick={() => { playCyberSound('click'); setErrorMsg(''); setRouteView(null); }}
                  className="golden-os-feedback-filter-btn"
                  style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRegistering}
                  className="golden-os-primary-action"
                  style={{ padding: '10px 14px', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 700, justifyContent: 'center' }}
                >
                  <Plus size={15} />
                  <span>{isRegistering ? 'Registering...' : 'Register Kiosk'}</span>
                </button>
              </div>
            </form>
      </div>
    );
  }

  // ── SUBPAGE 2: KIOSK / SENSOR DETAIL VIEW ──────────────────────────────────
  const isExplicitDeviceDetail = routeView?.mode === 'detail';
  const resolvedActiveDevice = isExplicitDeviceDetail
    ? (devices.find(d => String(d.id) === String(routeView.id)) ||
        routeView.item ||
        DEMO_DEVICES.find(d => isSandbox && String(d.id) === String(routeView.id)) ||
        null)
    : (isDesktopSplit && !registerViewContent && devices.length > 0 ? devices[0] : null);

  let detailViewContent = null;
  if (isExplicitDeviceDetail || resolvedActiveDevice) {
    const activeDevice = resolvedActiveDevice;

    if (!activeDevice) {
      detailViewContent = (
        <div className="golden-os-page-bottom-safe">
          <div className="golden-os-window">
            <div className="golden-os-body" style={{ textAlign: 'center', padding: '40px 20px' }}>
              <Monitor size={36} color="#916d30" style={{ opacity: 0.45, marginBottom: '10px' }} />
              <div style={{ fontWeight: 700, color: '#25231f', marginBottom: '6px' }}>Device not loaded</div>
              <button type="button" className="golden-os-action-pill" onClick={() => setRouteView(null)}>
                Back to Fleet
              </button>
            </div>
          </div>
        </div>
      );
    } else {

    const isOnline = Boolean(activeDevice.is_online);

    detailViewContent = (
      <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
            {/* Compact Header Card */}
            <div className="golden-os-inset-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <div className="golden-os-avatar" style={{
                  background: isOnline ? '#ecfdf5' : '#fef2f2',
                  color: isOnline ? '#059669' : '#dc2626',
                  borderColor: isOnline ? '#a7f3d0' : '#fecaca'
                }}>
                  {isOnline ? <Wifi size={18} /> : <WifiOff size={18} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#25231f', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {activeDevice.name}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#696358' }}>
                    ID: {activeDevice.device_identifier} • {activeDevice.device_type}
                  </div>
                </div>
              </div>

              <span style={{
                background: isOnline ? '#ecfdf5' : '#fef2f2',
                border: `1px solid ${isOnline ? '#a7f3d0' : '#fecaca'}`,
                color: isOnline ? '#059669' : '#dc2626',
                fontSize: '0.74rem',
                fontWeight: 800,
                padding: '4px 12px',
                borderRadius: '999px'
              }}>
                {activeDevice.status}
              </span>
            </div>

            {/* Hardware Telemetry Details */}
            <div className="golden-os-form-section">
              <div className="golden-os-form-section-title">Live Sensor Telemetry</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                <div className="golden-os-inset-card">
                  <div style={{ fontSize: '0.72rem', color: '#696358', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Camera size={13} color="#80602c" /> CAMERA OPTICS
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: activeDevice.camera_status === 'OK' ? '#059669' : '#dc2626', marginTop: '4px' }}>
                    {activeDevice.camera_status}
                  </div>
                </div>

                <div className="golden-os-inset-card">
                  <div style={{ fontSize: '0.72rem', color: '#696358', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Cpu size={13} color="#80602c" /> LATENCY
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: '#25231f', marginTop: '4px' }}>
                    {activeDevice.network_latency_ms ? `${activeDevice.network_latency_ms} ms` : 'N/A'}
                  </div>
                </div>

                <div className="golden-os-inset-card">
                  <div style={{ fontSize: '0.72rem', color: '#696358', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Battery size={13} color="#80602c" /> POWER STATE
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: '#25231f', marginTop: '4px' }}>
                    {activeDevice.battery_level ? `${activeDevice.battery_level}%` : 'Mains Power'}
                  </div>
                </div>

                <div className="golden-os-inset-card">
                  <div style={{ fontSize: '0.72rem', color: '#696358', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Clock size={13} color="#80602c" /> SYNC BACKLOG
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: activeDevice.pending_sync_count > 0 ? '#d97706' : '#059669', marginTop: '4px' }}>
                    {activeDevice.pending_sync_count} pending
                  </div>
                </div>
              </div>
            </div>

            {/* Deployment Info */}
            <div className="golden-os-list-shell">
              <div className="golden-os-list-row" style={{ cursor: 'default' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#58534a', fontSize: '0.84rem' }}>
                  <MapPin size={15} color="#916d30" />
                  <span>Campus Placement</span>
                </div>
                <strong style={{ fontSize: '0.85rem', color: '#25231f' }}>
                  {activeDevice.location || 'Not specified'}
                </strong>
              </div>
              <div className="golden-os-list-row" style={{ cursor: 'default' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#58534a', fontSize: '0.84rem' }}>
                  <Clock size={15} color="#916d30" />
                  <span>Last Heartbeat</span>
                </div>
                <strong style={{ fontSize: '0.85rem', color: '#25231f' }}>
                  {activeDevice.minutes_since_heartbeat}m ago • v{activeDevice.app_version || '2.4.1'}
                </strong>
              </div>
            </div>

            {/* External Hardware Integration Endpoint */}
            <div className="golden-os-form-section" style={{ gap: '8px' }}>
              <div className="golden-os-form-section-title">External Hardware API</div>
              <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#5c4b30', background: '#faf5ea', padding: '8px 10px', borderRadius: '9px', border: '1px solid #e4d8bd', overflowWrap: 'anywhere' }}>
                POST {API_BASE_URL}/devices/heartbeat · ID: {activeDevice.device_identifier}
              </div>
              <div className="students-half-row">
                <button
                  type="button"
                  className="golden-os-feedback-filter-btn"
                  onClick={() => handleCopyWebhook(activeDevice)}
                  style={{ width: '100%', minWidth: 0, justifyContent: 'center', gap: '5px', padding: '9px 8px', fontSize: '0.78rem' }}
                >
                  {copiedEndpoint ? <Check size={14} color="#047857" /> : <Copy size={14} />}
                  <span>{copiedEndpoint ? 'Copied API' : 'Copy API'}</span>
                </button>
                <button
                  type="button"
                  className="golden-os-primary-action"
                  onClick={() => handleTestHeartbeat(activeDevice)}
                  disabled={isPinging}
                  style={{ width: '100%', minWidth: 0, justifyContent: 'center', gap: '5px', padding: '9px 8px', fontSize: '0.78rem', borderRadius: '10px' }}
                >
                  <Activity size={14} />
                  <span>{isPinging ? 'Pinging...' : 'Test Heartbeat'}</span>
                </button>
              </div>
            </div>
      </div>
    );
    }
  }

  if (!isDesktopSplit && registerViewContent) {
    return registerViewContent;
  }
  if (!isDesktopSplit && detailViewContent) {
    return detailViewContent;
  }

  // ── MAIN SCREEN: CLEAN EXTERNAL HARDWARE REGISTER ─────────────────────────────
  const listViewContent = (
    <div className="golden-os-page-bottom-safe" style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
          {/* 50-50 Top Filter & Add Hardware Bar */}
          <div className="students-half-row">
            <select
              className="form-input"
              aria-label="Filter hardware status"
              value={statusFilter}
              onChange={(e) => { playCyberSound('click'); setStatusFilter(e.target.value); }}
              style={{ width: '100%', minWidth: 0, height: '38px', fontSize: '0.78rem', padding: '0 8px' }}
            >
              <option value="ALL">All Hardware</option>
              <option value="ONLINE">Online</option>
              <option value="OFFLINE">Offline</option>
              <option value="DEGRADED">Degraded</option>
            </select>

            <button
              type="button"
              onClick={() => { playCyberSound('click'); setErrorMsg(''); setRouteView({ mode: 'register' }); }}
              className="golden-os-primary-action"
              style={{ width: '100%', minWidth: 0, padding: '9px 8px', borderRadius: '11px', fontSize: '0.78rem', gap: '4px', justifyContent: 'center', whiteSpace: 'nowrap' }}
            >
              <Plus size={14} style={{ flexShrink: 0 }} />
              <span>Add Hardware</span>
            </button>
          </div>

          {successMsg && (
            <div className="feedback-banner success" role="status">
              <CheckCircle2 size={16} />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="feedback-banner error" role="alert">
              <AlertTriangle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Ruled Hardware Register Table */}
          {devices.length === 0 ? (
            <div className="golden-os-inset-card" style={{ padding: '32px 16px', alignItems: 'center', textAlign: 'center', gap: '8px' }}>
              <Monitor size={30} style={{ color: '#9c8b6e' }} />
              <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#25231f' }}>No Hardware Registered</div>
              <span style={{ fontSize: '0.78rem', color: '#6b5b3e' }}>Tap Add Hardware to connect an external scanner or kiosk.</span>
            </div>
          ) : (
            <div className="monthly-register-card">
              <div className="monthly-register-table-wrap" data-no-swipe="true">
                <table className="monthly-register-table student-master-register-table">
                  <thead>
                    <tr>
                      <th className="monthly-register-sticky col-name" style={{ left: 0 }}>Hardware Name</th>
                      <th>Type</th>
                      <th>Location</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map(d => {
                      const isOnline = Boolean(d.is_online);
                      const isSelected = isDesktopSplit && !registerViewContent && resolvedActiveDevice && String(resolvedActiveDevice.id) === String(d.id);
                      return (
                        <tr
                          key={d.id}
                          className={`student-reg-row ${isSelected ? 'is-selected' : ''}`}
                          onClick={() => {
                            playCyberSound('click');
                            setRouteView({ mode: 'detail', id: String(d.id), item: d });
                          }}
                        >
                          <td className="monthly-register-sticky col-name" style={{ left: 0 }}>
                            <button
                              type="button"
                              className="monthly-register-name-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                playCyberSound('click');
                                setRouteView({ mode: 'detail', id: String(d.id), item: d });
                              }}
                              title={`${d.name} (${d.device_identifier})`}
                            >
                              {d.name}
                            </button>
                          </td>
                          <td className="student-reg-cell-muted">{d.device_type || 'KIOSK'}</td>
                          <td className="student-reg-cell-muted">{d.location || '—'}</td>
                          <td>
                            <span className={`student-reg-face-pill ${isOnline ? 'is-enrolled' : 'is-pending'}`} style={{ cursor: 'default' }}>
                              {d.status}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="student-reg-edit-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                playCyberSound('click');
                                setRouteView({ mode: 'detail', id: String(d.id), item: d });
                              }}
                            >
                              View
                            </button>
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
          {registerViewContent || detailViewContent || (
            <div className="golden-os-window" style={{ padding: '36px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <Monitor size={30} style={{ color: '#9c8b6e' }} />
              <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#2b2112' }}>Select a kiosk device</div>
              <div style={{ fontSize: '0.82rem', color: '#6b5b3e', maxWidth: '300px' }}>
                Click any scanner kiosk on the left to inspect camera health, latency, and sync telemetry, or onboard a new kiosk.
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return listViewContent;
}
