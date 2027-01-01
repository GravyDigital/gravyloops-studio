import React, { useRef } from 'react';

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
  size = 32,
  color = '#ff8c32',
  label,
  displayValue,
  bipolar = false,
  onChange,
}) => {
  const startY = useRef(0);
  const startVal = useRef(value);

  const clamped = Math.max(min, Math.min(max, value));
  const norm = (clamped - min) / Math.max(0.00001, max - min);

  // Arc from -135 deg to +135 deg
  const angleDeg = -135 + norm * 270;
  const r = size * 0.39;
  const cx = size / 2;
  const cy = size / 2;

  const polar = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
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
  const pointerEnd = polar(angleDeg);

  return (
    <div className="flex flex-col items-center gap-0.5 select-none">
      <div
        className="relative cursor-ns-resize flex items-center justify-center rounded-full"
        style={{ width: size, height: size }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onDoubleClick={handleDoubleClick}
        title={`${label ? `${label}: ` : ''}${displayValue ?? value.toFixed(2)} (drag vertically, Shift for fine, double-click to reset)`}
      >
        <svg width={size} height={size}>
          <path
            d={arcPath(-135, 135)}
            fill="none"
            stroke="#2a303e"
            strokeWidth={3}
            strokeLinecap="round"
          />
          {Math.abs(angleDeg - activeStart) > 1 && (
            <path
              d={arcPath(activeStart, angleDeg)}
              fill="none"
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}
          <circle cx={cx} cy={cy} r={size * 0.27} fill="#1d222c" stroke="#363e50" strokeWidth={1.2} />
          <line
            x1={cx}
            y1={cy}
            x2={cx + (pointerEnd.x - cx) * 0.65}
            y2={cy + (pointerEnd.y - cy) * 0.65}
            stroke="#f1f5f9"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </svg>
      </div>
      {label && <span className="text-[10px] text-slate-400 leading-none tracking-tight">{label}</span>}
      {displayValue && <span className="text-[9px] lcd-font text-slate-500 leading-none">{displayValue}</span>}
    </div>
  );
};
