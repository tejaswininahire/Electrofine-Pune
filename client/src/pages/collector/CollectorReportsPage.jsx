import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatedCounter,
  AreaChart,
  BarChart,
  LineChart,
  PieChart,
  ProgressRing,
} from '../../components/collector/CollectorCharts';
import { useCollector } from '../../components/collector/collectorContextValue';
import {
  exportCollectorCsv,
  exportCollectorExcel,
  exportCollectorPdf,
} from '../../components/collector/collectorExport';
import {
  computeCollectorMetrics,
  filterPickupsByPeriod,
} from '../../components/collector/collectorMetrics';
import { CollectorLayout } from '../../components/layout/CollectorLayout';
import { useAuth } from '../../hooks/useAuth';

export function CollectorReportsPage() {
  const { user } = useAuth();
  const { t, formatDate, pickups, fieldRecords } = useCollector();

  const [period, setPeriod] = useState('monthly'); // today | weekly | monthly | custom | all
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState('');
  const [exportErr, setExportErr] = useState('');

  const invalidCustomRange =
    period === 'custom' && dateFrom && dateTo && dateFrom > dateTo;

  const filteredPickups = useMemo(() => {
    if (invalidCustomRange) return [];
    return filterPickupsByPeriod(pickups, period, dateFrom, dateTo);
  }, [pickups, period, dateFrom, dateTo, invalidCustomRange]);

  const metrics = useMemo(
    () => computeCollectorMetrics(filteredPickups, fieldRecords),
    [filteredPickups, fieldRecords]
  );

  const collectorName =
    `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'Collector';

  const dateRangeLabel = useMemo(() => {
    if (period === 'today') return t('reports.periodToday');
    if (period === 'weekly') return t('reports.periodWeekly');
    if (period === 'monthly') return t('reports.periodMonthly');
    if (period === 'custom') {
      return `${dateFrom || '—'} → ${dateTo || '—'}`;
    }
    return t('reports.allTime');
  }, [period, dateFrom, dateTo, t]);

  const barItems = useMemo(
    () => [
      { label: t('workflow.assigned'), value: metrics.statusCounts.assigned, color: '#2563eb' },
      { label: t('workflow.accepted'), value: metrics.statusCounts.accepted, color: '#0e7c86' },
      { label: t('workflow.in_transit'), value: metrics.statusCounts.in_transit, color: '#d97706' },
      { label: t('workflow.completed'), value: metrics.statusCounts.completed, color: '#16a34a' },
      { label: t('workflow.cancelled'), value: metrics.statusCounts.cancelled, color: '#dc2626' },
    ],
    [metrics.statusCounts, t]
  );

  const pieItems = useMemo(
    () =>
      metrics.wasteBreakdown.slice(0, 6).map((w) => ({
        label: w.category,
        value: w.count,
      })),
    [metrics.wasteBreakdown]
  );

  const lineItems = useMemo(
    () =>
      metrics.dailySeries.map((d) => ({
        label: d.dateKey.slice(5),
        value: d.completed,
      })),
    [metrics.dailySeries]
  );

  const areaItems = useMemo(
    () =>
      metrics.dailySeries.map((d) => ({
        label: d.dateKey.slice(5),
        value: Number(d.weightKg.toFixed(1)),
      })),
    [metrics.dailySeries]
  );

  const handleExport = async (type) => {
    if (exporting || invalidCustomRange) return;
    setExporting(true);
    setExportMsg('');
    setExportErr('');
    try {
      const payload = {
        pickups: filteredPickups,
        metrics,
        collectorName,
        dateRangeLabel,
      };
      if (type === 'csv') {
        exportCollectorCsv(payload);
        setExportMsg(t('reports.exportSuccess', { format: 'CSV' }));
      } else if (type === 'excel') {
        exportCollectorExcel(payload);
        setExportMsg(t('reports.exportSuccess', { format: 'Excel' }));
      } else if (type === 'pdf') {
        await exportCollectorPdf(payload);
        setExportMsg(t('reports.exportSuccess', { format: 'PDF' }));
      }
    } catch {
      setExportErr(t('reports.exportError'));
    } finally {
      setExporting(false);
    }
  };

  const kpis = [
    { label: t('reports.assignedPickups'), val: metrics.totalPickups, tone: 'tone-blue' },
    { label: t('reports.completedPickups'), val: metrics.tripsCompleted, tone: 'tone-green' },
    { label: t('reports.pendingPickups'), val: metrics.pendingPickups, tone: 'tone-amber' },
    { label: t('reports.cancelledPickups'), val: metrics.cancelledPickups, tone: 'tone-red' },
    { label: t('reports.tripsCompleted'), val: metrics.tripsCompleted, tone: 'tone-green' },
    {
      label: t('reports.distanceTravelled'),
      val: metrics.distanceTravelledKm,
      dec: 1,
      suffix: ` ${t('dashboard.kmUnit')}`,
      tone: 'tone-blue',
    },
    {
      label: t('reports.weightCollected'),
      val: metrics.weightCollectedKg,
      dec: 1,
      suffix: ` ${t('dashboard.kgUnit')}`,
      tone: 'tone-teal',
    },
    {
      label: t('reports.workingHours'),
      val: metrics.workingHours,
      dec: 1,
      suffix: ` ${t('reports.hrsUnit')}`,
      tone: 'tone-teal',
    },
    {
      label: t('reports.avgPickupTime'),
      val: metrics.avgPickupMins,
      suffix: ` ${t('details.minsUnit')}`,
      tone: 'tone-amber',
    },
    {
      label: t('reports.successRate'),
      val: metrics.successRate,
      suffix: '%',
      tone: 'tone-green',
    },
  ];

  const periodOptions = [
    { key: 'today', label: t('reports.periodToday') },
    { key: 'weekly', label: t('reports.periodWeekly') },
    { key: 'monthly', label: t('reports.periodMonthly') },
    { key: 'custom', label: t('reports.periodCustom') },
    { key: 'all', label: t('reports.allTime') },
  ];

  return (
    <CollectorLayout title={t('reports.title')} subtitle={t('reports.subtitle')}>
      {/* Filter & Export Bar */}
      <section className="col-card col-filter-panel">
        <div className="col-chip-row" role="tablist" aria-label={t('reports.dateRangeLabel')}>
          {periodOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={period === opt.key}
              className={`col-filter-chip${period === opt.key ? ' active' : ''}`}
              onClick={() => setPeriod(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="col-rep-from">{t('reports.dateFrom')}</label>
              <input
                id="col-rep-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="col-rep-to">{t('reports.dateTo')}</label>
              <input
                id="col-rep-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
          </div>
        )}

        {invalidCustomRange && (
          <div className="col-banner col-banner-err" role="alert">
            <span>{t('reports.invalidRange')}</span>
          </div>
        )}

        <div className="col-pickup-actions" style={{ borderTop: 0, paddingTop: 0 }}>
          <button
            type="button"
            className="btn col-touch-btn"
            disabled={exporting || invalidCustomRange}
            onClick={() => handleExport('pdf')}
          >
            {exporting ? t('reports.exporting') : t('reports.exportPdf')}
          </button>
          <button
            type="button"
            className="btn btn-secondary col-touch-btn"
            disabled={exporting || invalidCustomRange}
            onClick={() => handleExport('excel')}
          >
            {t('reports.exportExcel')}
          </button>
          <button
            type="button"
            className="btn btn-secondary col-touch-btn"
            disabled={exporting || invalidCustomRange}
            onClick={() => handleExport('csv')}
          >
            {t('reports.exportCsv')}
          </button>
          <button
            type="button"
            className="btn btn-secondary col-touch-btn"
            onClick={() => window.print()}
          >
            {t('reports.printReport')}
          </button>
        </div>

        {exportMsg && (
          <div className="col-banner col-banner-ok" role="status" style={{ marginBottom: 0 }}>
            <span>{exportMsg}</span>
          </div>
        )}
        {exportErr && (
          <div className="col-banner col-banner-err" role="alert" style={{ marginBottom: 0 }}>
            <span>{exportErr}</span>
          </div>
        )}
      </section>

      {/* 10 Summary Metric Cards */}
      <section
        className="col-kpi-grid"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}
        aria-label={t('reports.collectorPerformance')}
      >
        {kpis.map((k) => (
          <article key={k.label} className={`col-kpi-card ${k.tone}`}>
            <span className="col-kpi-label">{k.label}</span>
            <strong className="col-kpi-value">
              <AnimatedCounter
                value={k.val}
                decimals={k.dec || 0}
                suffix={k.suffix || ''}
              />
            </strong>
          </article>
        ))}
      </section>

      {/* 4 Charts Grid (Bar, Pie, Line, Area) */}
      <section className="col-charts-grid">
        <article className="col-card">
          <div className="col-card-head">
            <h2>{t('reports.barChartTitle')}</h2>
          </div>
          {filteredPickups.length === 0 ? (
            <div className="empty-state">
              <p>{t('reports.noData')}</p>
            </div>
          ) : (
            <BarChart items={barItems} ariaLabel={t('reports.barChartTitle')} />
          )}
        </article>

        <article className="col-card">
          <div className="col-card-head">
            <h2>{t('reports.pieChartTitle')}</h2>
          </div>
          {pieItems.length === 0 ? (
            <div className="empty-state">
              <p>{t('reports.noData')}</p>
            </div>
          ) : (
            <PieChart
              items={pieItems}
              centerLabel={t('reports.assignedPickups')}
              ariaLabel={t('reports.pieChartTitle')}
            />
          )}
        </article>

        <article className="col-card">
          <div className="col-card-head">
            <h2>{t('reports.lineChartTitle')}</h2>
          </div>
          {lineItems.length === 0 ? (
            <div className="empty-state">
              <p>{t('reports.noData')}</p>
            </div>
          ) : (
            <LineChart items={lineItems} ariaLabel={t('reports.lineChartTitle')} />
          )}
        </article>

        <article className="col-card">
          <div className="col-card-head">
            <h2>{t('reports.areaChartTitle')}</h2>
          </div>
          {areaItems.length === 0 ? (
            <div className="empty-state">
              <p>{t('reports.noData')}</p>
            </div>
          ) : (
            <AreaChart
              items={areaItems}
              unit={t('dashboard.kgUnit')}
              ariaLabel={t('reports.areaChartTitle')}
            />
          )}
        </article>
      </section>

      {/* Collector Performance Snapshot & Recent Activities */}
      <div className="col-details-grid">
        <section className="col-card">
          <div className="col-card-head">
            <h2>{t('reports.collectorPerformance')}</h2>
            <ProgressRing percent={metrics.successRate} size={64} />
          </div>
          <dl className="detail-grid">
            <div>
              <dt>{t('reports.dateRangeLabel')}</dt>
              <dd>{dateRangeLabel}</dd>
            </div>
            <div>
              <dt>{t('reports.successRate')}</dt>
              <dd>{metrics.successRate}%</dd>
            </div>
            <div>
              <dt>{t('reports.workingHours')}</dt>
              <dd>
                {metrics.workingHours} {t('reports.hrsUnit')}
              </dd>
            </div>
            <div>
              <dt>{t('reports.avgPickupTime')}</dt>
              <dd>
                {metrics.avgPickupMins} {t('details.minsUnit')}
              </dd>
            </div>
          </dl>
        </section>

        <section className="col-card">
          <div className="col-card-head">
            <h2>{t('reports.recentActivities')}</h2>
          </div>
          {filteredPickups.length === 0 ? (
            <div className="empty-state">
              <p>{t('reports.noData')}</p>
            </div>
          ) : (
            <div className="col-pickup-list">
              {filteredPickups.slice(0, 5).map((item) => {
                const st = String(item.status || 'assigned').toLowerCase();
                return (
                  <div
                    key={item.request_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      paddingBottom: '10px',
                      borderBottom: '1px solid var(--col-border)',
                    }}
                  >
                    <div>
                      <Link
                        to={`/collector/pickups/${item.request_id}`}
                        className="text-link"
                      >
                        #{item.request_id} · {item.name}
                      </Link>
                      <div className="col-field-hint">
                        {item.waste_type} · {Number(item.quantity || 0).toFixed(2)}{' '}
                        {t('dashboard.kgUnit')} · {formatDate(item.completed_date || item.scheduled_date || item.created_at)}
                      </div>
                    </div>
                    <span className={`status-pill status-${st}`}>
                      {t(`workflow.${st}`)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </CollectorLayout>
  );
}
