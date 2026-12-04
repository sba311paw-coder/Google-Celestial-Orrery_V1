import React, { useEffect, useState } from 'react';
import { Orbit, X } from 'lucide-react';
import { ActiveResonanceNotification } from '../data/resonanceNotifications';

interface ResonanceNotificationPanelProps {
  notifications: ActiveResonanceNotification[];
  dockCollapsed: boolean;
  zenMode: boolean;
  onDismiss: (toastId: string) => void;
  onFocusBody: (bodyId: string) => void;
}

interface NotificationToastItemProps {
  item: ActiveResonanceNotification;
  onDismiss: (toastId: string) => void;
  onFocusBody: (bodyId: string) => void;
}

const NotificationToastItem: React.FC<NotificationToastItemProps> = ({
  item,
  onDismiss,
  onFocusBody,
}) => {
  const [hovered, setHovered] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (hovered || closing) return;
    const timer = window.setTimeout(() => {
      setClosing(true);
    }, item.durationMs);
    return () => window.clearTimeout(timer);
  }, [hovered, closing, item.durationMs]);

  useEffect(() => {
    if (!closing) return;
    const removeTimer = window.setTimeout(() => {
      onDismiss(item.toastId);
    }, 210);
    return () => window.clearTimeout(removeTimer);
  }, [closing, item.toastId, onDismiss]);

  const handleDismissClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setClosing(true);
  };

  const titleLabel = item.isMultiBodyChain
    ? `${item.bodies.length}-Body Resonance`
    : 'Orbital Resonance';
  const statusLabel = item.phase === 'exact' ? 'Exact Lock' : 'Approaching';
  const bodySummary = item.bodies.map((b) => b.shortName).join(' · ');

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-lg border border-slate-800/95 bg-[#0a0f1c]/96 shadow-xl transition-all duration-200 ${
        closing
          ? 'opacity-0 translate-y-1.5 pointer-events-none'
          : 'resonance-toast-enter opacity-100 translate-y-0'
      }`}
    >
      <div className="flex items-start justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => onFocusBody(item.focusBodyId)}
          title={`Focus ${item.bodies[0]?.name ?? 'planet'} to inspect ${item.ratioLabel} orbital resonance`}
          className="flex-1 min-w-0 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/60 rounded"
        >
          {/* Top Row: Ratio + Event Title + Angular Separation */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Orbit
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: item.accentHex }}
                aria-hidden="true"
              />
              <span
                className="font-mono-tabular text-xs font-semibold tracking-tight shrink-0"
                style={{ color: item.accentHex }}
              >
                {item.ratioLabel}
              </span>
              <span className="text-[11px] font-medium text-slate-200 group-hover:text-white truncate transition-colors">
                {titleLabel}
              </span>
            </div>
            <span className="font-mono-tabular text-[10px] text-slate-400 shrink-0">
              Δ{item.separationDeg.toFixed(1)}°
            </span>
          </div>

          {/* Bottom Row: Participating Planets + Phase */}
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300 min-w-0">
            <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
              {item.bodies.slice(0, 4).map((b) => (
                <span
                  key={b.id}
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: b.color }}
                />
              ))}
            </span>
            <span className="truncate text-slate-200">{bodySummary}</span>
            <span className="text-slate-600 shrink-0" aria-hidden="true">
              ·
            </span>
            <span
              className={`font-mono-tabular text-[10px] shrink-0 ${
                item.phase === 'exact' ? 'text-amber-300' : 'text-slate-400'
              }`}
            >
              {statusLabel}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={handleDismissClick}
          aria-label={`Dismiss ${item.ratioLabel} resonance notification`}
          className="p-0.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Subtle hairline auto-dismiss rail */}
      <div className="h-[2px] w-full bg-slate-800/80 overflow-hidden" aria-hidden="true">
        <div
          className={`h-full w-full origin-left resonance-toast-progress ${
            hovered ? 'resonance-toast-progress-paused' : ''
          }`}
          style={{
            backgroundColor: item.accentHex,
            animationDuration: `${item.durationMs}ms`,
          }}
        />
      </div>
    </div>
  );
};

export const ResonanceNotificationPanel: React.FC<ResonanceNotificationPanelProps> = ({
  notifications,
  dockCollapsed,
  zenMode,
  onDismiss,
  onFocusBody,
}) => {
  if (notifications.length === 0) return null;

  return (
    <section
      aria-label="Orbital resonance notifications"
      aria-hidden={zenMode}
      className={`pointer-events-none fixed right-3 sm:right-6 z-30 flex flex-col gap-1.5 w-[min(320px,calc(100vw-1.5rem))] zen-hud-layer ${
        dockCollapsed ? 'bottom-12' : 'bottom-[196px] sm:bottom-[192px]'
      } ${zenMode ? 'zen-hud-hidden zen-hud-offset-right' : 'zen-hud-visible'}`}
    >
      {notifications.map((item) => (
        <NotificationToastItem
          key={item.toastId}
          item={item}
          onDismiss={onDismiss}
          onFocusBody={onFocusBody}
        />
      ))}
    </section>
  );
};
