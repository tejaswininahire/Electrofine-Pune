import { useEffect, useState } from 'react';

const CHART_PALETTE = [
  '#2c7a59',
  '#0e7c86',
  '#2563eb',
  '#d97706',
  '#7c3aed',
  '#16a34a',
  '#0284c7',
  '#dc2626',
];

export function AnimatedCounter({ value, decimals = 0, suffix = '' }) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [animatedValue, setAnimatedValue] = useState(0);

  const prefersReduced =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const shouldAnimate = target > 0 && !prefersReduced;

  useEffect(() => {
    if (!shouldAnimate) return undefined;

    let raf = null;
    const duration = 550;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedValue(target * eased);
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setAnimatedValue(target);
      }
    };

    raf = requestAnimationFrame(step);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [shouldAnimate, target]);

  const display = shouldAnimate ? animatedValue : target;

  return (
    <span>
      {decimals > 0 ? display.toFixed(decimals) : Math.round(display)}
      {suffix}
    </span>
  );
}

export function ProgressRing({ percent = 0, size = 56, strokeWidth = 6, color = '#2c7a59' }) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="col-ring" aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#e2e8f0"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x={size / 2}
        y={size / 2 + 4}
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fill="#0f172a"
      >
        {clamped}%
      </text>
    </svg>
  );
}

export function BarChart({ items = [], ariaLabel = 'Bar chart' }) {
  if (!items.length) return null;
  const maxVal = Math.max(1, ...items.map((d) => Number(d.value || 0)));
  const width = 480;
  const height = 210;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const slotW = plotW / items.length;
  const barW = Math.min(44, slotW * 0.56);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="col-chart-svg" role="img" aria-label={ariaLabel}>
      {[0, 0.5, 1].map((tick) => {
        const y = padT + plotH - tick * plotH;
        return (
          <g key={tick}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {Math.round(tick * maxVal)}
            </text>
          </g>
        );
      })}
      {items.map((item, idx) => {
        const val = Number(item.value || 0);
        const barH = (val / maxVal) * plotH;
        const x = padL + idx * slotW + (slotW - barW) / 2;
        const y = padT + plotH - barH;
        const fill = item.color || CHART_PALETTE[idx % CHART_PALETTE.length];
        return (
          <g key={item.label}>
            <rect x={x} y={y} width={barW} height={Math.max(2, barH)} rx="6" fill={fill}>
              <title>{`${item.label}: ${val}`}</title>
            </rect>
            <text
              x={x + barW / 2}
              y={Math.max(12, y - 5)}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#0f172a"
            >
              {val}
            </text>
            <text
              x={x + barW / 2}
              y={height - 10}
              textAnchor="middle"
              fontSize="10"
              fill="#475569"
            >
              {String(item.label).slice(0, 12)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function PieChart({ items = [], centerLabel = '', ariaLabel = 'Pie chart' }) {
  if (!items.length) return null;
  const total = items.reduce((sum, d) => sum + Number(d.value || 0), 0) || 1;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const slices = items.reduce((acc, item, idx) => {
    const startRatio = acc.length > 0 ? acc[acc.length - 1].endRatio : 0;
    const frac = Number(item.value || 0) / total;
    acc.push({
      item,
      idx,
      dashLen: frac * circumference,
      dashOffset: -startRatio * circumference,
      endRatio: startRatio + frac,
    });
    return acc;
  }, []);

  return (
    <div className="col-pie-layout">
      <svg viewBox="0 0 150 150" className="col-pie-svg" role="img" aria-label={ariaLabel}>
        {slices.map(({ item, idx, dashLen, dashOffset }) => {
          const val = Number(item.value || 0);
          const color = item.color || CHART_PALETTE[idx % CHART_PALETTE.length];
          return (
            <circle
              key={item.label}
              cx="75"
              cy="75"
              r={radius}
              fill="transparent"
              stroke={color}
              strokeWidth="22"
              strokeDasharray={`${dashLen} ${circumference - dashLen}`}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 75 75)"
            >
              <title>{`${item.label}: ${val}`}</title>
            </circle>
          );
        })}
        <text x="75" y="72" textAnchor="middle" fontSize="18" fontWeight="700" fill="#0f172a">
          {total}
        </text>
        {centerLabel && (
          <text x="75" y="88" textAnchor="middle" fontSize="9.5" fill="#64748b">
            {centerLabel}
          </text>
        )}
      </svg>
      <div className="col-pie-legend">
        {items.map((item, idx) => {
          const color = item.color || CHART_PALETTE[idx % CHART_PALETTE.length];
          const pct = Math.round((Number(item.value || 0) / total) * 100);
          return (
            <div key={item.label} className="col-legend-row">
              <span className="col-legend-left">
                <span className="col-legend-dot" style={{ backgroundColor: color }} />
                <span>{item.label}</span>
              </span>
              <strong>
                {item.value} ({pct}%)
              </strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LineChart({
  items = [],
  ariaLabel = 'Line chart',
  stroke = '#2c7a59',
  showArea = false,
  unit = '',
}) {
  if (!items.length) return null;
  const maxVal = Math.max(1, ...items.map((d) => Number(d.value || 0)));
  const width = 480;
  const height = 200;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const count = items.length;

  const points = items.map((item, idx) => {
    const val = Number(item.value || 0);
    const x = count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
    const y = padT + plotH - (val / maxVal) * plotH;
    return { x, y, val, label: item.label };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 0
      ? `M ${points[0].x.toFixed(1)},${padT + plotH} L ${points
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' L ')} L ${points[points.length - 1].x.toFixed(1)},${padT + plotH} Z`
      : '';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="col-chart-svg" role="img" aria-label={ariaLabel}>
      {[0, 0.5, 1].map((tick) => {
        const y = padT + plotH - tick * plotH;
        return (
          <g key={tick}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {Math.round(tick * maxVal)}
            </text>
          </g>
        );
      })}
      {showArea && areaPath && <path d={areaPath} fill="rgba(44, 122, 89, 0.16)" />}
      {points.length > 1 && (
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
      )}
      {points.map((p, idx) => (
        <g key={`${p.label}-${idx}`}>
          <circle cx={p.x} cy={p.y} r="4" fill={stroke} stroke="#ffffff" strokeWidth="1.5">
            <title>{`${p.label}: ${p.val}${unit ? ` ${unit}` : ''}`}</title>
          </circle>
          {(count <= 8 || idx % Math.ceil(count / 6) === 0 || idx === count - 1) && (
            <text x={p.x} y={height - 8} textAnchor="middle" fontSize="9.5" fill="#475569">
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function AreaChart(props) {
  return <LineChart {...props} showArea />;
}
