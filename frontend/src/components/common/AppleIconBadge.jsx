const APPLE_TONES = {
  blue: {
    bg: 'linear-gradient(145deg, #38bdf8 0%, #007aff 100%)',
    shadow: '0 3px 8px rgba(0, 122, 255, 0.28)',
  },
  indigo: {
    bg: 'linear-gradient(145deg, #818cf8 0%, #5856d6 100%)',
    shadow: '0 3px 8px rgba(88, 86, 214, 0.28)',
  },
  purple: {
    bg: 'linear-gradient(145deg, #c084fc 0%, #af52de 100%)',
    shadow: '0 3px 8px rgba(175, 82, 222, 0.28)',
  },
  pink: {
    bg: 'linear-gradient(145deg, #fb7185 0%, #ff2d55 100%)',
    shadow: '0 3px 8px rgba(255, 45, 85, 0.28)',
  },
  red: {
    bg: 'linear-gradient(145deg, #ff6961 0%, #ff3b30 100%)',
    shadow: '0 3px 8px rgba(255, 59, 48, 0.28)',
  },
  orange: {
    bg: 'linear-gradient(145deg, #ffb340 0%, #ff9500 100%)',
    shadow: '0 3px 8px rgba(255, 149, 0, 0.28)',
  },
  green: {
    bg: 'linear-gradient(145deg, #4ade80 0%, #34c759 100%)',
    shadow: '0 3px 8px rgba(52, 199, 89, 0.28)',
  },
  teal: {
    bg: 'linear-gradient(145deg, #2dd4bf 0%, #0d9488 100%)',
    shadow: '0 3px 8px rgba(13, 148, 136, 0.28)',
  },
  slate: {
    bg: 'linear-gradient(145deg, #94a3b8 0%, #475569 100%)',
    shadow: '0 3px 8px rgba(71, 85, 105, 0.26)',
  },
};

export default function AppleIconBadge({
  icon: Icon,
  tone = 'blue',
  size = 36,
  iconSize = 18,
  style = {},
}) {
  const palette = APPLE_TONES[tone] || APPLE_TONES.blue;
  const radius = Math.round(size * 0.28);

  return (
    <span
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        borderRadius: `${radius}px`,
        background: palette.bg,
        boxShadow: `${palette.shadow}, inset 0 1px 0 rgba(255, 255, 255, 0.35)`,
        color: '#ffffff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        position: 'relative',
        ...style,
      }}
    >
      {Icon && <Icon size={iconSize} strokeWidth={2.2} color="#ffffff" />}
    </span>
  );
}
