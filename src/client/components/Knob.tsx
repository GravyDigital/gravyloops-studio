import React, { useId, useRef } from 'react';

interface KnobProps {
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  size?: number;
  color?: string;
  label?: string;
  displayValue?: string;
  bipolar?: boolean;
  onChange: (value: number) => void;
}

export const Knob: React.FC<KnobProps> = ({
  value,
  min,
  max,
  defaultValue,
  size = 34,
  color = '#ff9830',
  label,
  displayValue,
  bipolar = false,
  onChange,
}) => {
  const uid = useId().replace(/:/g, '');
  const startY = useRef(0);
  const startVal = useRef(value);

  const clamped = Math.max(min, Math.min(max, value));
  const norm = (clamped - min) / Math.max(0.00001, max - min);

  // Arc from -135 deg to +135 deg
  const angleDeg = -135 + norm * 270;
  const r = size * 0.41;
  const cx = size / 2;
  const cy = size / 2;

  const polar = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };

  const arcPath = (startDeg: number, endDeg: number) => {
    const s = polar(startDeg);
    const e = polar(endDeg);
    const diff = endDeg - startDeg;
    const largeArc = Math.abs(diff) > 180 ? 1 : 0;
    const sweep = diff >= 0 ? 1 : 0;
    return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} ${sweep} ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    startY.current = e.clientY;
    startVal.current = value;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!e.buttons) return;
    const dy = startY.current - e.clientY;
    const sensitivity = e.shiftKey ? 450 : 140;
    const delta = (dy / sensitivity) * (max - min);
    const next = Math.max(min, Math.min(max, startVal.current + delta));
    onChange(Number(next.toFixed(4)));
  };

  const handleDoubleClick = () => {
    if (defaultValue !== undefined) onChange(defaultValue);
  };

  const activeStart = bipolar ? 0 : -135;
  const notchInner = polar(angleDeg, size * 0.1);
  const notchOuter = polar(angleDeg, size * 0.25);

  return (
    <div className="flex flex-col items-center gap-0.5 select-none group">
      <div
        className="relative cursor-ns-resize flex items-center justify-center rounded-full"
        style={{ width: size, height: size }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onDoubleClick={handleDoubleClick}
        title={`${label ? `${label}: ` : ''}${displayValue ?? value.toFixed(2)} (drag vertically, Shift for fine, double-click to reset)`}
      >
        <svg width={size} height={size} className="overflow-visible">
          <defs>
            <radialGradient id={`cap_${uid}`} cx="38%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#484e5c" />
              <stop offset="58%" stopColor="#262a33" />
              <stop offset="100%" stopColor="#16181e" />
            </radialGradient>
            <filter id={`glow_${uid}`} x="-35%" y="-35%" width="170%" height="170%">
              <feDropShadow dx="0" dy="0" stdDeviation="1.4" floodColor={color} floodOpacity="0.65" />
            </filter>
          </defs>

          {/* Recessed track background */}
          <path
            d={arcPath(-135, 135)}
            fill="none"
            stroke="#0d0f13"
            strokeWidth={3.4}
            strokeLinecap="round"
          />
          <path
            d={arcPath(-135, 135)}
            fill="none"
            stroke="#2a2f3a"
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Illuminated value LED arc */}
          {Math.abs(angleDeg - activeStart) > 1 && (
            <path
              d={arcPath(activeStart, angleDeg)}
              fill="none"
              stroke={color}
              strokeWidth={2.5}
              strokeLinecap="round"
              filter={`url(#glow_${uid})`}
            />
          )}

          {/* Drop shadow & outer knurled collar */}
          <circle cx={cx} cy={cy + 1} r={size * 0.29} fill="rgba(0,0,0,0.65)" />
          <circle cx={cx} cy={cy} r={size * 0.29} fill="#0c0d10" stroke="#3c424f" strokeWidth={0.9} />

          {/* Machined 3D metallic knob cap */}
          <circle
            cx={cx}
            cy={cy}
            r={size * 0.255}
            fill={`url(#cap_${uid})`}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={0.7}
            className="transition-all group-hover:brightness-110"
          />

          {/* Indicator notch */}
          <line
            x1={notchInner.x}
            y1={notchInner.y}
            x2={notchOuter.x}
            y2={notchOuter.y}
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </div>
      {label && (
        <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#9aa1b0] leading-none">
          {label}
        </span>
      )}
      {displayValue && (
        <span className="text-[9px] lcd-font text-[#717886] group-hover:text-[#cfd5e2] transition-colors leading-none">
          {displayValue}
        </span>
      )}
    </div>
  );
};
