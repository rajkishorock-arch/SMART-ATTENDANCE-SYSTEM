export default function NotificationBell({ unreadCount = 0, onClick, playCyberSound }) {
  const handleClick = (e) => {
    if (playCyberSound) playCyberSound('click');
    if (onClick) onClick(e);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Notifications"
      title="Notifications"
      style={{
        background: 'transparent',
        border: 'none',
        borderRadius: '10px',
        width: '38px',
        height: '38px',
        padding: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        position: 'relative',
        marginRight: '8px',
        flexShrink: 0,
        filter: 'drop-shadow(0 2px 4px rgba(255, 59, 48, 0.25))',
      }}
    >
      <svg width="38" height="38" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <mask id="notifBellMask">
            <rect width="64" height="64" fill="white" />
            <circle cx="44" cy="20" r="9.5" fill="black" />
          </mask>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="15" fill="#ff3b30" />
        <g mask="url(#notifBellMask)">
          <path
            d="M32 13.5c-1.8 0-3.2 1.3-3.4 3-6.4 1.4-10.6 7-10.6 13.8v7.6l-3.4 4.2c-1 1.2-.1 3 1.5 3h31.8c1.6 0 2.5-1.8 1.5-3L46 37.9v-7.6c0-6.8-4.2-12.4-10.6-13.8-.2-1.7-1.6-3-3.4-3z"
            fill="#ffffff"
          />
        </g>
        <path d="M26.5 47.2a5.5 5.5 0 0 0 11 0h-11z" fill="#ffffff" />
        <circle cx="44" cy="20" r="6.4" fill="#ffd4d1" />
      </svg>
      {unreadCount > 0 && (
        <span style={{
          position: 'absolute',
          top: '-4px',
          right: '-4px',
          background: '#111827',
          border: '1.5px solid #ffffff',
          color: '#ffffff',
          fontSize: '0.65rem',
          fontWeight: 800,
          minWidth: '18px',
          height: '18px',
          borderRadius: '10px',
          padding: '0 4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)'
        }}>
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}
