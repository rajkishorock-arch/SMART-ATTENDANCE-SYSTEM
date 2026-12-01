/**
 * CameraAttractHud — State-aware 4-corner bracket viewfinder with subtle
 * verification flash, error shake, and real-time framing/lighting micro-hints.
 */
export default function CameraAttractHud({
  active,
  mode = 'attendance',
  livenessStatus = 'pending',
  isAlreadyMarked = false,
  qualityHint = '',
}) {
  if (!active) return null;

  const isVerified = livenessStatus === 'verified' || livenessStatus === 'success';
  const isVerifying = livenessStatus === 'verifying' || livenessStatus === 'liveness' || livenessStatus === 'matching';
  const isError = livenessStatus === 'failed' || livenessStatus === 'error';

  const stateClass = isAlreadyMarked
    ? 'hud-state-already'
    : isVerified
      ? 'hud-state-verified'
      : isError
        ? 'hud-state-failed'
        : isVerifying
          ? 'hud-state-active'
          : 'hud-state-searching';

  return (
    <div
      className={`camera-attract-hud camera-attract-${mode} clean-attract-hud ${stateClass}`}
      aria-hidden="true"
    >
      <div className="pro-hud-frame">
        <span className="pro-hud-corner pro-hud-tl" />
        <span className="pro-hud-corner pro-hud-tr" />
        <span className="pro-hud-corner pro-hud-bl" />
        <span className="pro-hud-corner pro-hud-br" />

        {isVerified && !isAlreadyMarked && (
          <div className="pro-hud-verified-badge">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
        )}
      </div>

      {qualityHint && !isVerified && (
        <div className="pro-hud-hint-pill">{qualityHint}</div>
      )}
    </div>
  );
}
