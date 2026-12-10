import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ManagerLayout } from '../../components/layout/ManagerLayout';
import { fetchManagerDashboard } from '../../api/manager.api';

const PERIOD_OPTIONS = [
  { key: 'day', label: 'Last 30 Days' },
  { key: 'month', label: 'Last 12 Months' },
  { key: 'year', label: 'Last 5 Years' },
];

const MATERIAL_COLORS = [
  '#1F6E4C',
  '#0E7C86',
  '#2E4FBE',
  '#A8701C',
  '#6B3FC0',
  '#4CAF50',
  '#0284C7',
  '#D97706',
  '#7C3AED',
  '#475569',
];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatStatus(status) {
  return String(status || 'pending')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ManagerDashboardPage({
  LayoutComponent = ManagerLayout,
  basePath = '/manager',
  title = 'Manager Operations Dashboard',
  subtitle = 'Operational overview of e-waste pickups, trends, materials, and customer feedback',
}) {
  const Layout = LayoutComponent;
  const [period, setPeriod] = useState('day');
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dashboard, setDashboard] = useState(null);

  useEffect(() => {
    let cancelled = false;

    fetchManagerDashboard(period)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data?.status === 'success') {
          setDashboard(res.data);
          setError('');
        } else {
          setError(res.data?.message || 'Unable to load manager dashboard.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading manager dashboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [period, refreshTick]);

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setRefreshTick((prev) => prev + 1);
  };

  const handlePeriodChange = (nextPeriod) => {
    if (nextPeriod === period) return;
    setLoading(true);
    setError('');
    setPeriod(nextPeriod);
  };

  const metrics = dashboard?.metrics;
  const timeSeries = dashboard?.time_series || { labels: [], values: [] };
  const materials = dashboard?.material_breakdown || { labels: [], values: [] };
  const recentRequests = Array.isArray(dashboard?.recent_requests)
    ? dashboard.recent_requests
    : [];
  const feedbackSummary = dashboard?.feedback_summary || {
    total: 0,
    avg_rating: 0,
    breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
  };

  const maxTimeValue = Math.max(1, ...(timeSeries.values || [0]));
  const maxMaterialValue = Math.max(1, ...(materials.values || [0]));

  return (
    <Layout title={title} subtitle={subtitle}>
      <div className="portal-toolbar">
        <div className="action-row">
          <Link to={`${basePath}/requests`} className="btn">
            Manage Requests
          </Link>
          <Link to={`${basePath}/feedback`} className="btn btn-secondary">
            View Feedback
          </Link>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleRefresh}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="alert alert-error error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRefresh}
          >
            Retry
          </button>
        </div>
      )}

      {loading && !dashboard ? (
        <section className="panel-card" aria-busy="true">
          <div className="loading-panel">
            <span className="spinner" aria-hidden="true" />
            <span>Loading manager dashboard...</span>
          </div>
        </section>
      ) : (
        <>
          <section className="stats-grid" aria-label="Operational KPIs">
            <article className="stat-card">
              <span className="stat-label">Total Pickups</span>
              <strong className="stat-value">{metrics?.total_pickups ?? 0}</strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">Pending Pickups</span>
              <strong className="stat-value">{metrics?.pending_pickups ?? 0}</strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">Completed Pickups</span>
              <strong className="stat-value">{metrics?.completed_pickups ?? 0}</strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">Total Waste Collected</span>
              <strong className="stat-value">
                {Number(metrics?.total_waste ?? 0).toFixed(2)} kg
              </strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">Estimated CO2 Saved</span>
              <strong className="stat-value">
                {Number(metrics?.co2_saved ?? 0).toFixed(2)} kg
              </strong>
            </article>
            <article className="stat-card">
              <span className="stat-label">This Month vs Last Month</span>
              <strong className="stat-value">
                {metrics?.this_month ?? 0} / {metrics?.last_month ?? 0}
              </strong>
            </article>
          </section>

          <div className="manager-charts-grid">
            <section className="panel-card">
              <div className="card-header">
                <div>
                  <h2>Pickup Volume Trend</h2>
                  <p className="subtitle">Requests created over selected period</p>
                </div>
                <div className="filter-tabs" role="tablist" aria-label="Time series period">
                  {PERIOD_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      role="tab"
                      aria-selected={period === opt.key}
                      className={`filter-tab${period === opt.key ? ' active' : ''}`}
                      onClick={() => handlePeriodChange(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {timeSeries.labels.length === 0 ? (
                <div className="empty-state">
                  <p>No time-series data available for this period.</p>
                </div>
              ) : (
                (() => {
                  const width = 540;
                  const height = 190;
                  const padL = 32;
                  const padR = 14;
                  const padT = 14;
                  const padB = 30;
                  const plotW = width - padL - padR;
                  const plotH = height - padT - padB;
                  const count = timeSeries.labels.length;
                  const points = timeSeries.labels.map((label, idx) => {
                    const val = Number(timeSeries.values[idx] || 0);
                    const x = count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
                    const y = padT + plotH - (val / maxTimeValue) * plotH;
                    return { x, y, val, label };
                  });
                  const polyPoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                  const areaPath =
                    points.length > 0
                      ? `M ${points[0].x.toFixed(1)},${padT + plotH} L ${points
                          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                          .join(' L ')} L ${points[points.length - 1].x.toFixed(1)},${padT + plotH} Z`
                      : '';
                  return (
                    <div className="timeseries-chart" aria-label="Pickup trend chart">
                      <svg
                        viewBox={`0 0 ${width} ${height}`}
                        className="svg-line-chart"
                        role="img"
                        aria-label="Pickup volume trend line chart"
                      >
                        {[0, 0.5, 1].map((t) => {
                          const gy = padT + plotH - t * plotH;
                          const tickVal = Math.round(t * maxTimeValue);
                          return (
                            <g key={t}>
                              <line
                                x1={padL}
                                y1={gy}
                                x2={width - padR}
                                y2={gy}
                                stroke="#e2e8f0"
                                strokeWidth="1"
                              />
                              <text
                                x={padL - 6}
                                y={gy + 4}
                                textAnchor="end"
                                fontSize="10"
                                fill="#64748b"
                              >
                                {tickVal}
                              </text>
                            </g>
                          );
                        })}
                        {areaPath && (
                          <path d={areaPath} fill="rgba(44, 122, 89, 0.14)" />
                        )}
                        {points.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#2c7a59"
                            strokeWidth="2.5"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            points={polyPoints}
                          />
                        )}
                        {points.map((p, idx) => (
                          <g key={`${p.label}-${idx}`}>
                            <circle cx={p.x} cy={p.y} r="3.5" fill="#1e5a42">
                              <title>{`${p.label}: ${p.val} pickups`}</title>
                            </circle>
                            {(count <= 12 || idx % 5 === 0) && (
                              <text
                                x={p.x}
                                y={height - 8}
                                textAnchor="middle"
                                fontSize="9.5"
                                fill="#64748b"
                              >
                                {p.label}
                              </text>
                            )}
                          </g>
                        ))}
                      </svg>
                    </div>
                  );
                })()
              )}
            </section>

            <section className="panel-card">
              <div className="card-header">
                <div>
                  <h2>Top 10 Waste Materials</h2>
                  <p className="subtitle">Breakdown by e-waste category</p>
                </div>
              </div>

              {materials.labels.length === 0 ? (
                <div className="empty-state">
                  <p>No material breakdown data available yet.</p>
                </div>
              ) : (
                (() => {
                  const totalMat = materials.values.reduce((acc, v) => acc + Number(v || 0), 0) || 1;
                  const radius = 54;
                  const circumference = 2 * Math.PI * radius;
                  let accumulated = 0;
                  return (
                    <div className="svg-doughnut-layout">
                      <svg
                        viewBox="0 0 150 150"
                        className="svg-doughnut-chart"
                        role="img"
                        aria-label="Top waste materials breakdown chart"
                      >
                        {materials.labels.map((label, idx) => {
                          const count = Number(materials.values[idx] || 0);
                          const fraction = count / totalMat;
                          const dashLen = fraction * circumference;
                          const dashOffset = -accumulated * circumference;
                          accumulated += fraction;
                          const color = MATERIAL_COLORS[idx % MATERIAL_COLORS.length];
                          return (
                            <circle
                              key={label}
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
                              <title>{`${label}: ${count}`}</title>
                            </circle>
                          );
                        })}
                        <text
                          x="75"
                          y="72"
                          textAnchor="middle"
                          fontSize="18"
                          fontWeight="700"
                          fill="#0f172a"
                        >
                          {totalMat}
                        </text>
                        <text x="75" y="88" textAnchor="middle" fontSize="10" fill="#64748b">
                          requests
                        </text>
                      </svg>

                      <div className="chart-bars" style={{ flex: 1, minWidth: 0 }}>
                        {materials.labels.map((label, idx) => {
                          const count = Number(materials.values[idx] || 0);
                          const pct = Math.round((count / maxMaterialValue) * 100);
                          const color = MATERIAL_COLORS[idx % MATERIAL_COLORS.length];
                          return (
                            <div key={label} className="chart-bar-item">
                              <div className="chart-bar-meta">
                                <span className="chart-legend-name">
                                  <span
                                    className="chart-legend-dot"
                                    style={{ backgroundColor: color }}
                                  />
                                  {label}
                                </span>
                                <strong>{count}</strong>
                              </div>
                              <div className="chart-bar-track">
                                <div
                                  className="chart-bar-fill"
                                  style={{ width: `${pct}%`, background: color }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              )}
            </section>
          </div>

          <div className="manager-charts-grid">
            <section className="panel-card">
              <div className="card-header">
                <h2>Latest 5 Pickup Requests</h2>
                <Link to={`${basePath}/requests`} className="text-link">
                  View All Requests
                </Link>
              </div>

              {recentRequests.length === 0 ? (
                <div className="empty-state">
                  <p>No pickup requests found.</p>
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Customer</th>
                        <th>Waste Type</th>
                        <th>Qty</th>
                        <th>Status</th>
                        <th>Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentRequests.map((reqItem) => {
                        const statusClass = String(reqItem.status || 'pending')
                          .toLowerCase()
                          .replace(/[^a-z_]/g, '');
                        return (
                          <tr key={reqItem.request_id}>
                            <td>#{reqItem.request_id}</td>
                            <td>{reqItem.name}</td>
                            <td>{reqItem.waste_type}</td>
                            <td>{Number(reqItem.quantity).toFixed(2)} kg</td>
                            <td>
                              <span className={`status-pill status-${statusClass}`}>
                                {formatStatus(reqItem.status)}
                              </span>
                            </td>
                            <td>{formatDate(reqItem.created_at)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel-card">
              <div className="card-header">
                <div>
                  <h2>Customer Feedback Summary</h2>
                  <p className="subtitle">
                    Average {Number(feedbackSummary.avg_rating || 0).toFixed(2)} / 5 across{' '}
                    {feedbackSummary.total || 0} reviews
                  </p>
                </div>
                <Link to={`${basePath}/feedback`} className="text-link">
                  All Feedback
                </Link>
              </div>

              {feedbackSummary.total === 0 ? (
                <div className="empty-state">
                  <p>No customer feedback submitted yet.</p>
                </div>
              ) : (
                <div className="star-breakdown">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = Number(feedbackSummary.breakdown?.[star] || 0);
                    const pct =
                      feedbackSummary.total > 0
                        ? Math.round((count / feedbackSummary.total) * 100)
                        : 0;
                    return (
                      <div key={star} className="star-row">
                        <span className="star-label">{star} ★</span>
                        <div className="chart-bar-track">
                          <div className="chart-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="star-count">{count}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </Layout>
  );
}
