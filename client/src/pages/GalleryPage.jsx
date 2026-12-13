import { useEffect, useMemo, useRef, useState } from 'react';
import { PublicLayout } from '../components/layout/PublicLayout';

/**
 * All gallery photographs use PNG files inside:
 *   client/public/assets/gallery/awareness-programs/
 *   client/public/assets/gallery/industrial-visits/
 *   client/public/assets/gallery/workshops-seminars/
 * Drop photo-1.png, photo-2.png, etc. into the matching folder to display them automatically.
 */
const GALLERY_ACTIVITIES = [
  {
    id: 'awareness-programs',
    title: 'Awareness Programs',
    subtitle:
      'Community outreach and educational campaigns promoting responsible e-waste disposal and environmental stewardship.',
    items: [
      {
        id: 'ap-1',
        src: '/assets/about/about-1.png',
        alt: 'Electrofine awareness initiative and community green pledge',
        title: 'Community Green Pledge Drive',
        description:
          'Collaborating with citizens and partners to promote responsible e-waste disposal and green habits.',
      },
      {
        id: 'ap-2',
        src: '/assets/gallery/awareness-programs/photo-1.png',
        alt: 'Electrofine and BMC e-waste awareness rally with volunteers holding placards',
        title: 'BMC Public Awareness Rally',
        description:
          'Street outreach campaign with volunteers raising awareness about safe e-waste recycling.',
      },
      {
        id: 'ap-3',
        src: '/assets/gallery/awareness-programs/photo-2.png',
        alt: 'Awareness Programs activity photograph 2',
        title: 'Neighborhood E-Waste Campaign',
        description:
          'Door-to-door educational initiative encouraging households to hand over electronics safely.',
      },
      {
        id: 'ap-4',
        src: '/assets/gallery/awareness-programs/photo-3.png',
        alt: 'Awareness Programs activity photograph 3',
        title: 'Public Sustainability Exhibition',
        description:
          'Showcasing circular economy principles and safe material recovery pathways to local communities.',
      },
      {
        id: 'ap-5',
        src: '/assets/gallery/awareness-programs/photo-4.png',
        alt: 'Awareness Programs activity photograph 4',
        title: 'Earth Day Awareness Rally',
        description:
          'Community participation highlighting zero-landfill electronics recycling across Pune & PCMC.',
      },
    ],
  },
  {
    id: 'industrial-visits',
    title: 'Industrial Visits',
    subtitle:
      'Guided tours of our recycling facility showcasing safe dismantling, material recovery, and compliant workflows.',
    items: [
      {
        id: 'iv-1',
        src: '/assets/about/about-2.png',
        alt: 'Visitors at the Electrofine E-Waste & Plastic Recycling Training Center',
        title: 'Training Center Facility Tour',
        description:
          'Student delegation visiting the Bhosari E-Waste & Plastic Recycling Training Center.',
      },
      {
        id: 'iv-2',
        src: '/assets/about/about-3.png',
        alt: 'Electrofine recycling operations and collection vehicle team',
        title: 'Collection & Segregation Operations',
        description:
          'Live walkthrough of compliant e-waste intake, protective gear protocols, and sorting lines.',
      },
      {
        id: 'iv-3',
        src: '/assets/gallery/industrial-visits/photo-1.png',
        alt: 'Industrial Visits activity photograph 1',
        title: 'Dismantling Unit Demonstration',
        description:
          'Observing safe component separation of circuit boards, cables, and IT hardware.',
      },
      {
        id: 'iv-4',
        src: '/assets/gallery/industrial-visits/photo-2.png',
        alt: 'Industrial Visits activity photograph 2',
        title: 'Engineering College Delegation',
        description:
          'Hands-on orientation on CPCB/MPCB compliance and chain-of-custody tracking.',
      },
      {
        id: 'iv-5',
        src: '/assets/gallery/industrial-visits/photo-3.png',
        alt: 'Industrial Visits activity photograph 3',
        title: 'Material Recovery Showcase',
        description:
          'Demonstrating copper, precious metal, and plastic recovery streams at the facility.',
      },
    ],
  },
  {
    id: 'workshops-seminars',
    title: 'Workshops & Seminars',
    subtitle:
      'Interactive training sessions and sustainability talks empowering students, institutions, and corporate teams.',
    items: [
      {
        id: 'ws-1',
        src: '/assets/gallery/workshops-seminars/photo-1.png',
        alt: 'Workshops & Seminars activity photograph 1',
        title: 'E-Waste Segregation Workshop',
        description:
          'Practical training on identifying recyclable components versus hazardous electronic materials.',
      },
      {
        id: 'ws-2',
        src: '/assets/gallery/workshops-seminars/photo-2.png',
        alt: 'Workshops & Seminars activity photograph 2',
        title: 'Corporate Sustainability Seminar',
        description:
          'Briefing IT and enterprise teams on EPR obligations and certified asset disposal.',
      },
      {
        id: 'ws-3',
        src: '/assets/gallery/workshops-seminars/photo-3.png',
        alt: 'Workshops & Seminars activity photograph 3',
        title: 'Circular Economy Panel Talk',
        description:
          'Industry-academic dialogue on sustainable urban e-waste infrastructure and innovation.',
      },
      {
        id: 'ws-4',
        src: '/assets/gallery/workshops-seminars/photo-4.png',
        alt: 'Workshops & Seminars activity photograph 4',
        title: 'Youth Eco-Leadership Session',
        description:
          'Empowering student volunteers to organize structured e-waste collection drives on campus.',
      },
      {
        id: 'ws-5',
        src: '/assets/gallery/workshops-seminars/photo-5.png',
        alt: 'Workshops & Seminars activity photograph 5',
        title: 'Safety & Compliance Training',
        description:
          'Dedicated workshop on battery handling, PPE standards, and environmentally sound recycling.',
      },
    ],
  },
];

function getRelativeOffset(index, activeIndex, total) {
  let diff = index - activeIndex;
  if (total > 2) {
    const half = Math.floor(total / 2);
    if (diff > half) diff -= total;
    if (diff < -half) diff += total;
  }
  return diff;
}

function getCardPositionClass(offset) {
  if (offset === 0) return 'is-center';
  if (offset === -1) return 'is-left';
  if (offset === 1) return 'is-right';
  return offset < 0 ? 'is-far-left' : 'is-far-right';
}

function toPublicFilePath(src) {
  return `client/public${src}`;
}

function CenterFocusCarousel({
  activity,
  missingSrcs,
  onImageMissing,
  onSelectItem,
  isLightboxOpen,
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef(null);
  const total = activity.items.length;

  useEffect(() => {
    if (total <= 1 || isPaused || isLightboxOpen) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, 2000);

    return () => window.clearInterval(timer);
  }, [total, isPaused, isLightboxOpen]);

  function stepCarousel(direction, e) {
    if (e) e.stopPropagation();
    if (total <= 1) return;
    setActiveIndex((prev) => (prev + direction + total) % total);
  }

  function handleTouchStart(e) {
    if (e.touches && e.touches.length === 1) {
      touchStartX.current = e.touches[0].clientX;
    }
  }

  function handleTouchEnd(e) {
    if (touchStartX.current === null || !e.changedTouches?.length) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(deltaX) > 40) {
      stepCarousel(deltaX < 0 ? 1 : -1);
    }
  }

  return (
    <div
      className="gallery-carousel-wrap"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsPaused(false);
        }
      }}
    >
      <div
        className="gallery-stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        role="region"
        aria-label={`${activity.title} carousel`}
      >
        {total > 1 && (
          <button
            type="button"
            className="gallery-stage-nav gallery-stage-prev"
            onClick={(e) => stepCarousel(-1, e)}
            aria-label={`Previous ${activity.title} activity`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        )}

        <div className="gallery-stage-track">
          {activity.items.map((item, idx) => {
            const offset = getRelativeOffset(idx, activeIndex, total);
            const posClass = getCardPositionClass(offset);
            const isMissing = missingSrcs.has(item.src);

            return (
              <article
                key={item.id}
                className={`gallery-focus-card ${posClass}`}
                role="button"
                tabIndex={offset === 0 ? 0 : -1}
                aria-label={`View ${item.title}`}
                onClick={() => onSelectItem({ ...item, activityTitle: activity.title })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectItem({ ...item, activityTitle: activity.title });
                  }
                }}
              >
                <div className="gallery-focus-media">
                  {!isMissing ? (
                    <img
                      src={item.src}
                      alt={item.alt}
                      className="gallery-focus-img"
                      onError={() => onImageMissing(item.src)}
                    />
                  ) : (
                    <div className="gallery-placeholder-box" aria-hidden="true" />
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {total > 1 && (
          <button
            type="button"
            className="gallery-stage-nav gallery-stage-next"
            onClick={(e) => stepCarousel(1, e)}
            aria-label={`Next ${activity.title} activity`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        )}
      </div>

      {total > 1 && (
        <div className="gallery-carousel-dots" aria-label={`${activity.title} slide indicators`}>
          {activity.items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`gallery-carousel-dot${activeIndex === idx ? ' active' : ''}`}
              onClick={() => setActiveIndex(idx)}
              aria-label={`Focus slide ${idx + 1}: ${item.title}`}
              aria-current={activeIndex === idx ? 'true' : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function GalleryPage() {
  const [selectedId, setSelectedId] = useState(null);
  const [missingSrcs, setMissingSrcs] = useState(() => new Set());

  const allItems = useMemo(() => {
    const list = [];
    for (const activity of GALLERY_ACTIVITIES) {
      for (const item of activity.items) {
        list.push({ ...item, activityTitle: activity.title });
      }
    }
    return list;
  }, []);

  const selectedIndex = useMemo(
    () => (selectedId ? allItems.findIndex((item) => item.id === selectedId) : -1),
    [allItems, selectedId]
  );

  const activeItem = selectedIndex >= 0 ? allItems[selectedIndex] : null;
  const activeItemMissing = activeItem ? missingSrcs.has(activeItem.src) : false;

  function handleImageMissing(src) {
    setMissingSrcs((prev) => {
      if (prev.has(src)) return prev;
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  }

  useEffect(() => {
    if (!activeItem) return undefined;

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setSelectedId(null);
      } else if (e.key === 'ArrowRight' && allItems.length > 1) {
        const nextIdx = (selectedIndex + 1) % allItems.length;
        setSelectedId(allItems[nextIdx].id);
      } else if (e.key === 'ArrowLeft' && allItems.length > 1) {
        const prevIdx = (selectedIndex - 1 + allItems.length) % allItems.length;
        setSelectedId(allItems[prevIdx].id);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeItem, allItems, selectedIndex]);

  return (
    <PublicLayout>
      <div className="gallery-page">
        <section className="gallery-hero">
          <div className="gallery-hero-inner">
            <h1>Our Gallery</h1>
            <p className="gallery-hero-subtitle">
              A glimpse into our journey, initiatives, and efforts towards a sustainable future.
            </p>
          </div>
        </section>

        <div className="gallery-sections">
          {GALLERY_ACTIVITIES.map((activity) => (
            <section
              key={activity.id}
              className="gallery-activity-section"
              aria-labelledby={`gallery-heading-${activity.id}`}
            >
              <header className="gallery-activity-header">
                <h2 id={`gallery-heading-${activity.id}`}>{activity.title}</h2>
                <p>{activity.subtitle}</p>
              </header>

              <CenterFocusCarousel
                activity={activity}
                missingSrcs={missingSrcs}
                onImageMissing={handleImageMissing}
                onSelectItem={(item) => setSelectedId(item.id)}
                isLightboxOpen={Boolean(activeItem)}
              />
            </section>
          ))}
        </div>
      </div>

      {activeItem && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.title}
          onClick={() => setSelectedId(null)}
        >
          <div className="gallery-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="gallery-lightbox-close"
              onClick={() => setSelectedId(null)}
              aria-label="Close activity view"
            >
              ×
            </button>

            {!activeItemMissing ? (
              <div className="gallery-lightbox-media">
                <img
                  src={activeItem.src}
                  alt={activeItem.alt}
                  onError={() => handleImageMissing(activeItem.src)}
                />
              </div>
            ) : (
              <div className="gallery-lightbox-placeholder">
                <span className="gallery-lightbox-badge">{activeItem.activityTitle}</span>
                <h3>{activeItem.title}</h3>
                <p>
                  Place your PNG photo at <code>{toPublicFilePath(activeItem.src)}</code> and
                  refresh to display it here.
                </p>
              </div>
            )}

            <div className="gallery-lightbox-meta">
              <div>
                <div className="gallery-lightbox-tags">
                  <span className="gallery-lightbox-badge">{activeItem.activityTitle}</span>
                </div>
                <h3>{activeItem.title}</h3>
                <p className="gallery-lightbox-desc">{activeItem.description}</p>
              </div>

              {allItems.length > 1 && (
                <div className="gallery-lightbox-nav">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const prevIdx = (selectedIndex - 1 + allItems.length) % allItems.length;
                      setSelectedId(allItems[prevIdx].id);
                    }}
                    aria-label="Previous activity"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const nextIdx = (selectedIndex + 1) % allItems.length;
                      setSelectedId(allItems[nextIdx].id);
                    }}
                    aria-label="Next activity"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
