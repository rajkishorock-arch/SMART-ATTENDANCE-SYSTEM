import { createContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/authApi.js';
import { getSubdomainTenantSlug } from '../utils/tenantConfig';
import { getApiBaseUrl } from '../utils/platform';
import { wakeBackend } from '../utils/cameraScanner';
import { clearApiClientCache } from '../utils/apiClient';

export const AuthContext = createContext(null);

export const getRoleMismatchMessage = (expectedRole, actualRole) => {
  const portalNames = { student: 'Student', teacher: 'Teacher', hod: 'HOD', admin: 'Admin', parent: 'Parent' };
  const actual = portalNames[actualRole] || actualRole;
  return `This is a ${actual} account. Please select the "${actual}" tab to log in.`;
};

const resolveLoginTenantSlug = (workspaceSlug) => {
  const rawEnteredSlug = (workspaceSlug || '').trim().toLowerCase();
  const subdomainSlug = getSubdomainTenantSlug();
  return {
    targetSlug: rawEnteredSlug || subdomainSlug || 'default',
    isImplicitDefault: !rawEnteredSlug && !subdomainSlug,
  };
};

const syncStoredTenantSlug = (slug) => {
  const normalized = (slug || '').trim().toLowerCase();
  if (!normalized || normalized === 'default') {
    localStorage.removeItem('override_tenant');
    localStorage.removeItem('active_tenant_slug');
    localStorage.removeItem('cached_tenant_branding');
    return;
  }
  localStorage.setItem('override_tenant', normalized);
  localStorage.setItem('active_tenant_slug', normalized);
};

/** POST to an auth endpoint, automatically waking a sleeping Render backend and retrying on 502-504 or timeout. */
const postWithColdStartRetry = async (apiBaseUrl, endpoint, requestOptions, onWaking) => {
  const executeAttempt = async (timeoutMs) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(endpoint, { ...requestOptions, signal: controller.signal });
    } finally {
      clearTimeout(timeoutId);
    }
  };

  try {
    const res = await executeAttempt(35000);
    if (res.status >= 502 && res.status <= 504) {
      onWaking?.();
      const woke = await wakeBackend(apiBaseUrl, 60000).catch(() => false);
      if (!woke) {
        throw new Error('Server is still starting up. Please wait a few seconds and tap Sign In again.');
      }
      return await executeAttempt(45000);
    }
    return res;
  } catch (firstErr) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) throw firstErr;
    onWaking?.();
    const woke = await wakeBackend(apiBaseUrl, 60000).catch(() => false);
    return await executeAttempt(woke ? 45000 : 35000);
  }
};

const getStoredAuthItem = (key) => {
  try {
    return localStorage.getItem(key) || sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
};

const clearAuthStorage = () => {
  const keys = ['token', 'loginRole', 'userRole', 'cached_user'];
  keys.forEach((k) => {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
    try { sessionStorage.removeItem(k); } catch { /* ignore */ }
  });
};

const persistAuthSession = ({ accessToken, roleChoice, userObj, rememberMe = true }) => {
  clearAuthStorage();
  const target = rememberMe ? localStorage : sessionStorage;
  try {
    target.setItem('token', accessToken);
    if (roleChoice) target.setItem('loginRole', roleChoice);
    target.setItem('userRole', userObj.role);
    target.setItem('cached_user', JSON.stringify(userObj));
  } catch { /* ignore */ }
};

export function AuthProvider({ children }) {
  // Authentication State (checks both persistent localStorage and session-only sessionStorage)
  const [token, setToken] = useState(() => getStoredAuthItem('token'));
  const [userRole, setUserRole] = useState(() => getStoredAuthItem('userRole'));
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const savedUser = getStoredAuthItem('cached_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  const [sessionFetchError, setSessionFetchError] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginRole, setLoginRole] = useState('admin');
  const [loginWorkspaceSlug, setLoginWorkspaceSlug] = useState(() => {
    const saved = localStorage.getItem('active_tenant_slug') || '';
    return saved === 'default' ? '' : saved;
  });
  const [authError, setAuthError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [serverWarmingUp, setServerWarmingUp] = useState(false);
  const [isWakingOnSubmit, setIsWakingOnSubmit] = useState(false);
  const [activeTelemetry, setActiveTelemetry] = useState({ total_active: 0, students: 0, teachers: 0, admins: 0 });

  // Play sound helper
  const playSound = (type) => {
    if (typeof window !== 'undefined' && typeof window.playCyberSound === 'function') {
      window.playCyberSound(type);
    }
  };

  // Heartbeat ping helper
  const sendHeartbeat = useCallback(async () => {
    if (!token || token === 'guest-demo-token' || localStorage.getItem('isDemoMode') === 'true') return;
    try {
      await authApi.sendHeartbeat(token, currentUser?.id || 0);
    } catch (err) {
      console.error('Error sending heartbeat:', err);
    }
  }, [token, currentUser]);

  // Active users telemetry helper
  const fetchActiveUsers = useCallback(async () => {
    if (!token || token === 'guest-demo-token' || localStorage.getItem('isDemoMode') === 'true') return;
    try {
      const res = await authApi.fetchActiveUsers(token);
      if (res && res.ok) {
        const data = await res.json();
        setActiveTelemetry(data);
      }
    } catch (err) {
      console.error('Error fetching active users:', err);
    }
  }, [token]);

  // Handle Logout
  const handleLogout = useCallback((onLogoutCallback) => {
    playSound('click');
    clearApiClientCache();
    clearAuthStorage();
    localStorage.removeItem('isDemoMode');
    localStorage.removeItem('onboarding_tour_done');
    localStorage.removeItem('onboarding_guide_done');
    localStorage.removeItem('last_active_tab');
    localStorage.removeItem('last_active_sub_setting');
    localStorage.removeItem('cached_students');
    localStorage.removeItem('cached_students_timestamp');
    localStorage.removeItem('cached_stats');
    localStorage.removeItem('cached_stats_inst_id');
    localStorage.removeItem('cached_stats_timestamp');
    localStorage.removeItem('cached_stats_date');
    localStorage.removeItem('cached_logs');
    localStorage.removeItem('cached_logs_timestamp');
    localStorage.removeItem('cached_departments');
    localStorage.removeItem('cached_departmentsList');
    localStorage.removeItem('cached_teachers');
    localStorage.removeItem('cached_subjects');
    localStorage.removeItem('cached_schedules');
    localStorage.removeItem('override_tenant');
    localStorage.removeItem('active_tenant_slug');
    localStorage.removeItem('cached_tenant_branding');
    localStorage.removeItem('cached_students_inst_id');
    localStorage.removeItem('cached_student_logs');
    localStorage.removeItem('cached_campus_broadcasts');
    localStorage.removeItem('cached_blueprint');
    localStorage.removeItem('cached_leaves');
    localStorage.removeItem('cached_leave_requests');
    try {
      sessionStorage.clear();
      if (typeof window !== 'undefined' && window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch { /* ignore */ }
    setToken('');
    setUserRole('');
    setCurrentUser(null);
    setLoginPassword('');
    setLoginWorkspaceSlug('');
    setAuthError('');
    if (typeof onLogoutCallback === 'function') {
      onLogoutCallback();
    }
  }, []);

  // Fetch Session Info
  const fetchSessionInfo = useCallback(async (authToken, onSuccess, onError) => {
    if (!authToken || authToken === 'guest-demo-token' || localStorage.getItem('isDemoMode') === 'true') {
      return null;
    }
    const API_BASE_URL = getApiBaseUrl();
    setSessionFetchError(false);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/me`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setUserRole(data.role);
        setCurrentUser(data);
        localStorage.setItem('userRole', data.role);
        localStorage.setItem('cached_user', JSON.stringify(data));
        if (data.institution_slug) {
          syncStoredTenantSlug(data.institution_slug);
        }
        if (typeof onSuccess === 'function') {
          onSuccess(data, authToken);
        }
        return data;
      } else {
        if (res.status === 401 || res.status === 403) {
          handleLogout(onError);
        } else {
          console.error('Server error when fetching session info:', res.status);
          setSessionFetchError(true);
        }
      }
    } catch (err) {
      console.error('Failed to fetch session info (network error):', err);
      setSessionFetchError(true);
    }
  }, [handleLogout]);

  // Pre-warm backend silently when on login screen so cold-sleeping instances wake before Sign In is clicked
  useEffect(() => {
    if (!token) {
      const API_BASE_URL = getApiBaseUrl();
      wakeBackend(API_BASE_URL, 45000).then((ok) => {
        if (ok) setServerWarmingUp(false);
      }).catch(() => {});
    }
  }, [token]);

  // Handle Login submission cleanly without false "server waking up" flashes
  const handleLogin = useCallback(async (e, onSuccess, rememberMe = true) => {
    if (e && e.preventDefault) e.preventDefault();
    playSound('click');
    setAuthError('');
    setIsLoading(true);
    setIsWakingOnSubmit(false);
    setServerWarmingUp(false);

    const API_BASE_URL = getApiBaseUrl();

    const isParentLogin = loginRole === 'parent';
    const loginEndpoint = isParentLogin ? `${API_BASE_URL}/parents/login` : `${API_BASE_URL}/auth/token`;
    const { targetSlug, isImplicitDefault } = resolveLoginTenantSlug(loginWorkspaceSlug);
    if (isImplicitDefault) {
      syncStoredTenantSlug('default');
    }
    const loginHeaders = isParentLogin
      ? { 'Content-Type': 'application/json', 'X-Tenant-Slug': targetSlug }
      : { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Tenant-Slug': targetSlug };
    const loginBody = isParentLogin
      ? JSON.stringify({ email: loginEmail.trim().toLowerCase(), password: loginPassword })
      : (() => {
          const fd = new URLSearchParams();
          fd.append('username', loginEmail.trim().toLowerCase());
          fd.append('password', loginPassword);
          return fd;
        })();

    if (!navigator.onLine) {
      setAuthError('You are offline. Reconnect to sign in.');
      setIsLoading(false);
      return;
    }

    const slowTimer = setTimeout(() => {
      setIsWakingOnSubmit(true);
    }, 4500);

    try {
      const res = await postWithColdStartRetry(
        API_BASE_URL,
        loginEndpoint,
        { method: 'POST', headers: loginHeaders, body: loginBody },
        () => setIsWakingOnSubmit(true)
      );

      let data = {};
      const raw = await res.text();
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error('Invalid server response. Please try signing in again.');
      }

      if (res.ok && data.access_token) {
        let meData = data.user;
        if (!meData) {
          const meController = new AbortController();
          const meTimer = setTimeout(() => meController.abort(), 25000);
          try {
            const meRes = await fetch(`${API_BASE_URL}/auth/me`, {
              headers: { Authorization: `Bearer ${data.access_token}` },
              signal: meController.signal,
            });
            if (!meRes.ok) {
              throw new Error('Session validation failed');
            }
            meData = await meRes.json();
          } finally {
            clearTimeout(meTimer);
          }
        }
        if (meData.role !== loginRole) {
          playSound('error');
          setAuthError(getRoleMismatchMessage(loginRole, meData.role));
          return;
        }

        playSound('success');
        setAuthError('');
        setServerWarmingUp(false);
        persistAuthSession({
          accessToken: data.access_token,
          roleChoice: loginRole,
          userObj: meData,
          rememberMe,
        });
        if (meData.institution_slug) {
          syncStoredTenantSlug(meData.institution_slug);
        }
        sessionStorage.setItem('just_logged_in_tour', 'true');
        setToken(data.access_token);
        setUserRole(meData.role);
        setCurrentUser(meData);

        if (typeof onSuccess === 'function') {
          onSuccess({ token: data.access_token, userRole: meData.role, currentUser: meData });
        }
        return;
      }

      const detail = data.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d) => d.msg || JSON.stringify(d)).join(', ')
        : (detail || 'Incorrect email or password');
      playSound('error');
      setAuthError(msg);
      return;
    } catch (err) {
      playSound('error');
      if (!navigator.onLine) {
        setAuthError('You are offline. Reconnect to sign in.');
      } else if (err.name === 'AbortError') {
        setAuthError('Connection timed out while contacting the server. Please tap Sign In again.');
      } else {
        setAuthError(err?.message || 'Could not reach the sign-in service. Check your connection and try again.');
      }
    } finally {
      clearTimeout(slowTimer);
      setIsWakingOnSubmit(false);
      setIsLoading(false);
      setServerWarmingUp(false);
    }
  }, [loginEmail, loginPassword, loginRole, loginWorkspaceSlug]);

  // Handle SSO Login
  const handleSsoLogin = useCallback(async (provider, emailHint, onSuccess) => {
    playSound('click');
    setAuthError('');
    setIsLoading(true);
    setIsWakingOnSubmit(false);

    const { targetSlug, isImplicitDefault } = resolveLoginTenantSlug(loginWorkspaceSlug);
    if (isImplicitDefault) {
      syncStoredTenantSlug('default');
    }

    const API_BASE_URL = getApiBaseUrl();
    try {
      const res = await postWithColdStartRetry(
        API_BASE_URL,
        `${API_BASE_URL}/sso/login`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-Slug': targetSlug,
          },
          body: JSON.stringify({ provider, email_hint: emailHint }),
        },
        () => setIsWakingOnSubmit(true)
      );

      if (!res.ok) {
        let msg = 'SSO login failed';
        try {
          const errData = await res.json();
          msg = errData.detail || msg;
        } catch { /* ignore */ }
        throw new Error(msg);
      }

      const data = await res.json();
      if (!data.access_token) {
        throw new Error('SSO login failed (no access token)');
      }

      const meController = new AbortController();
      const meTimer = setTimeout(() => meController.abort(), 25000);
      let meData;
      try {
        const meRes = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${data.access_token}` },
          signal: meController.signal,
        });
        meData = meRes.ok ? await meRes.json() : { role: data.role, email: emailHint };
      } finally {
        clearTimeout(meTimer);
      }

      localStorage.setItem('token', data.access_token);
      localStorage.setItem('userRole', meData.role);
      localStorage.setItem('cached_user', JSON.stringify(meData));
      setToken(data.access_token);
      setUserRole(meData.role);
      setCurrentUser(meData);
      setLoginRole(meData.role);
      playSound('success');

      if (typeof onSuccess === 'function') {
        onSuccess({ token: data.access_token, userRole: meData.role, currentUser: meData });
      }
    } catch (e) {
      setAuthError(
        e.name === 'AbortError'
          ? 'Connection timed out while contacting the server. Please try again.'
          : (e.message || 'SSO login failed')
      );
      playSound('error');
    } finally {
      setIsWakingOnSubmit(false);
      setIsLoading(false);
    }
  }, [loginWorkspaceSlug]);

  // Heartbeat ping interval
  useEffect(() => {
    if (!token) return undefined;
    sendHeartbeat();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      sendHeartbeat();
    }, 60000);
    return () => clearInterval(interval);
  }, [token, sendHeartbeat]);

  const value = {
    token,
    setToken,
    userRole,
    setUserRole,
    currentUser,
    setCurrentUser,
    sessionFetchError,
    setSessionFetchError,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    loginRole,
    setLoginRole,
    loginWorkspaceSlug,
    setLoginWorkspaceSlug,
    authError,
    setAuthError,
    isLoading,
    setIsLoading,
    serverWarmingUp,
    setServerWarmingUp,
    isWakingOnSubmit,
    activeTelemetry,
    setActiveTelemetry,
    handleLogin,
    handleSsoLogin,
    handleLogout,
    fetchSessionInfo,
    sendHeartbeat,
    fetchActiveUsers,
    getRoleMismatchMessage,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthContext;
