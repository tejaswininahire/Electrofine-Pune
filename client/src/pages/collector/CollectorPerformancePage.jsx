import { useMemo, useState } from 'react';
import {
  AnimatedCounter,
  AreaChart,
  BarChart,
  ProgressRing,
} from '../../components/collector/CollectorCharts';
import { useCollector } from '../../components/collector/collectorContextValue';
import { CollectorIcon } from '../../components/collector/CollectorIcons';
import {
  computeCollectorMetrics,
  filterPickupsByPeriod,
  getPickupReferenceDate,
} from '../../components/collector/collectorMetrics';
import { CollectorLayout } from '../../components/layout/CollectorLayout';

export function CollectorPerformancePage() {
  const { t, locale, pickups, fieldRecords, dashboardStats } = useCollector();
  const [nowAnchor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const monthlyPickups = useMemo(
    () => filterPickupsByPeriod(pickups, 'monthly'),
    [pickups]
  );

  const monthlyMetrics = useMemo(
    () => computeCollectorMetrics(monthlyPickups, fieldRecords),
    [monthlyPickups, fieldRecords]
  );

  const overallMetrics = useMemo(
    () => computeCollectorMetrics(pickups, fieldRecords, dashboardStats),
    [pickups, fieldRecords, dashboardStats]
  );

  const efficiencyScore = useMemo(() => {
    const rate = overallMetrics.completionRate;
    const proofBonus = Math.min(10, overallMetrics.proofCount * 2);
    return Math.min(100, Math.round(rate * 0.9 + proofBonus));
  }, [overallMetrics]);

  const sixMonthSeries = useMemo(() => {
    const buckets = [];
    for (let i = 5; i >= 0; i -= 1) {
      const dt = new Date(nowAnchor.year, nowAnchor.month - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString(locale, { month: 'short' });
      buckets.push({ key, label, completed: 0, weightKg: 0 });
    }

    const bucketMap = new Map(buckets.map((b) => [b.key, b]));
    for (const p of pickups) {
      if (String(p.status || '').toLowerCase() !== 'completed') continue;
      const dt = (p.completed_date && new Date(p.completed_date)) || getPickupReferenceDate(p);
      if (!dt || Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const target = bucketMap.get(key);
      if (target) {
        target.completed += 1;
        const rec = fieldRecords[String(p.request_id)];
        target.weightKg += Number(rec?.collectedWeight || p.quantity || 0);
      }
    }
    return buckets;
  }, [pickups, fieldRecords, locale, nowAnchor.year, nowAnchor.month]);

  const badges = useMemo(
    () => [
      {
        id: 'first',
        title: t('performance.badgeFirst'),
        desc: t('performance.badgeFirstDesc'),
        unlocked: overallMetrics.tripsCompleted >= 1,
      },
      {
        id: 'ten',
        title: t('performance.badgeTenTrips'),
        desc: t('performance.badgeTenTripsDesc'),
        unlocked: overallMetrics.tripsCompleted >= 10,
      },
      {
        id: 'fiftyKg',
        title: t('performance.badgeFiftyKg'),
        desc: t('performance.badgeFiftyKgDesc'),
        unlocked: overallMetrics.weightCollectedKg >= 50,
      },
      {
        id: 'accuracy',
        title: t('performance.badgeAccuracy'),
        desc: t('performance.badgeAccuracyDesc'),
        unlocked: overallMetrics.totalPickups > 0 && overallMetrics.completionRate >= 90,
      },
      {
        id: 'proof',
        title: t('performance.badgeProof'),
        desc: t('performance.badgeProofDesc'),
        unlocked: overallMetrics.proofCount >= 3,
      },
    ],
    [overallMetrics, t]
  );

  return (
    <CollectorLayout title={t('performance.title')} subtitle={t('performance.subtitle')}>
      {/* Monthly Performance Summary */}
      <section className="col-card">
        <div className="col-card-head">
          <h2>{t('performance.monthlyPerformance')}</h2>
          <span className="badge badge-ok">
            {t('performance.efficiency')}: {efficiencyScore}%
          </span>
        </div>

        <div className="col-kpi-grid" style={{ marginBottom: 0 }}>
          <article className="col-kpi-card tone-green">
            <span className="col-kpi-label">{t('performance.completionRate')}</span>
            <div className="col-kpi-value-row">
              <strong className="col-kpi-value">
                <AnimatedCounter value={monthlyMetrics.completionRate} suffix="%" />
              </strong>
              <ProgressRing percent={monthlyMetrics.completionRate} />
            </div>
          </article>

          <article className="col-kpi-card tone-blue">
            <span className="col-kpi-label">{t('performance.tripsCompleted')}</span>
            <strong className="col-kpi-value">
              <AnimatedCounter value={monthlyMetrics.tripsCompleted} />
            </strong>
          </article>

          <article className="col-kpi-card tone-amber">
            <span className="col-kpi-label">{t('performance.avgPickupTime')}</span>
            <strong className="col-kpi-value">
              <AnimatedCounter
                value={monthlyMetrics.avgPickupMins}
                suffix={` ${t('details.minsUnit')}`}
              />
            </strong>
          </article>

          <article className="col-kpi-card tone-teal">
            <span className="col-kpi-label">{t('performance.totalWeight')}</span>
            <strong className="col-kpi-value">
              <AnimatedCounter
                value={overallMetrics.weightCollectedKg}
                decimals={1}
                suffix={` ${t('dashboard.kgUnit')}`}
              />
            </strong>
          </article>
        </div>
      </section>

      {/* Performance Graphs */}
      <section className="col-charts-grid">
        <article className="col-card">
          <div className="col-card-head">
            <h2>{t('performance.performanceGraph')}</h2>
          </div>
          <AreaChart
            items={sixMonthSeries.map((m) => ({
              label: m.label,
              value: Number(m.weightKg.toFixed(1)),
            }))}
            unit={t('dashboard.kgUnit')}
            ariaLabel={t('performance.performanceGraph')}
          />
        </article>

        <article className="col-card">
          <div className="col-card-head">
            <h2>{t('performance.tripsCompleted')}</h2>
          </div>
          <BarChart
            items={sixMonthSeries.map((m) => ({
              label: m.label,
              value: m.completed,
              color: '#2c7a59',
            }))}
            ariaLabel={t('performance.tripsCompleted')}
          />
        </article>
      </section>

      {/* Achievement Badges */}
      <section className="col-card">
        <div className="col-card-head">
          <div>
            <h2>{t('performance.badgesTitle')}</h2>
            <p className="subtitle" style={{ margin: '4px 0 0' }}>
              {t('performance.benchmarkDesc')}
            </p>
          </div>
        </div>

        <div className="col-badges-grid">
          {badges.map((b) => (
            <article
              key={b.id}
              className={`col-badge-card${b.unlocked ? ' unlocked' : ''}`}
            >
              <div className="col-kpi-top">
                <span className="col-kpi-icon">
                  <CollectorIcon name={b.unlocked ? 'award' : 'clock'} size={20} />
                </span>
                <span className={`badge ${b.unlocked ? 'badge-ok' : 'badge-warn'}`}>
                  {b.unlocked ? t('performance.unlocked') : t('performance.locked')}
                </span>
              </div>
              <strong style={{ fontSize: '0.98rem' }}>{b.title}</strong>
              <span className="col-field-hint">{b.desc}</span>
            </article>
          ))}
        </div>
      </section>
    </CollectorLayout>
  );
}
