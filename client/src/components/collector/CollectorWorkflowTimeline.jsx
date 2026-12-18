import { WORKFLOW_STAGES } from './collectorMetrics';
import { useCollector } from './collectorContextValue';

export function CollectorWorkflowTimeline({ currentStage = 'assigned', compact = false }) {
  const { t } = useCollector();
  const isTerminalCancelled = currentStage === 'cancelled' || currentStage === 'rejected';
  const activeIdx = isTerminalCancelled
    ? 0
    : Math.max(0, WORKFLOW_STAGES.indexOf(currentStage));

  if (isTerminalCancelled) {
    return (
      <div className="col-timeline-cancelled" role="status">
        <span className="status-pill status-cancelled">{t(`workflow.${currentStage}`)}</span>
      </div>
    );
  }

  const progressPct = Math.round((activeIdx / (WORKFLOW_STAGES.length - 1)) * 100);

  if (compact) {
    return (
      <div className="col-timeline-compact" aria-label={t('details.timelineTitle')}>
        <div className="col-timeline-bar-track">
          <div className="col-timeline-bar-fill" style={{ width: `${progressPct}%` }} />
        </div>
        <div className="col-timeline-compact-meta">
          <span>{t(`workflow.${WORKFLOW_STAGES[activeIdx]}`)}</span>
          <span>
            {activeIdx + 1} / {WORKFLOW_STAGES.length}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="col-timeline" role="list" aria-label={t('details.timelineTitle')}>
      <div className="col-timeline-progress-track" aria-hidden="true">
        <div className="col-timeline-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>
      <div className="col-timeline-steps">
        {WORKFLOW_STAGES.map((stage, idx) => {
          const done = idx < activeIdx || (stage === 'completed' && currentStage === 'completed');
          const active = idx === activeIdx && currentStage !== 'completed';
          return (
            <div
              key={stage}
              role="listitem"
              className={`col-timeline-step ${done ? 'done' : ''} ${active ? 'active' : ''}`}
            >
              <span className="col-timeline-node" aria-hidden="true">
                {done ? '✓' : idx + 1}
              </span>
              <span className="col-timeline-label">{t(`workflow.${stage}`)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
