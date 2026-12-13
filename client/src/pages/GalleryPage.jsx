import { useEffect, useMemo, useState } from 'react';
import { PublicLayout } from '../components/layout/PublicLayout';

/**
 * All gallery photographs use PNG files inside:
 *   client/public/assets/gallery/five-years-of-excellence/
 *   client/public/assets/gallery/awareness-programs/
 *   client/public/assets/gallery/industrial-visits/
 *   client/public/assets/gallery/workshops-seminars/
 * Drop photo-1.png, photo-2.png, etc. into any matching folder to display them automatically.
 */
function buildFolderSlots(prefix, folder, altPrefix, count) {
  return Array.from({ length: count }, (_, idx) => {
    const num = idx + 1;
    return {
      id: `${prefix}-slot-${num}`,
      src: `/assets/gallery/${folder}/photo-${num}.png`,
      alt: `${altPrefix} photograph ${num}`,
    };
  });
}

const GALLERY_ACTIVITIES = [
  {
    id: 'five-years-of-excellence',
    title: "Electrofine's Excellence in Every Spark.",
    subtitle: 'Celebrating 5 Years of Leading the Charge.',
    items: [
      {
        id: 'fy-about-1',
        src: '/assets/about/about-1.png',
        alt: 'Electrofine five-year journey awareness and community green pledge',
      },
      {
        id: 'fy-about-2',
        src: '/assets/about/about-2.png',
        alt: 'Visitors and team milestone at the Electrofine recycling training center',
      },
      {
        id: 'fy-about-3',
        src: '/assets/about/about-3.png',
        alt: 'Electrofine operations team and collection fleet milestone',
      },
      {
        id: 'fy-ap-1',
        src: '/assets/gallery/awareness-programs/photo-1.png',
        alt: 'Electrofine awareness rally and volunteer team milestone',
      },
      {
        id: 'fy-ws-5',
        src: '/assets/gallery/workshops-seminars/photo-5.png',
        alt: 'Electrofine workshop and team celebration milestone',
      },
      ...buildFolderSlots(
        'fy',
        'five-years-of-excellence',
        'Electrofine five-year celebration milestone',
        24
      ),
    ],
  },
  {
    id: 'awareness-programs',
    title: 'Awareness Programs',
    items: [
      {
        id: 'ap-1',
        src: '/assets/about/about-1.png',
        alt: 'Electrofine awareness initiative and community green pledge',
      },
      ...buildFolderSlots('ap', 'awareness-programs', 'Awareness Programs activity', 12),
    ],
  },
  {
    id: 'industrial-visits',
    title: 'Industrial Visits',
    items: [
      {
        id: 'iv-1',
        src: '/assets/about/about-2.png',
        alt: 'Visitors at the Electrofine E-Waste and Plastic Recycling Training Center',
      },
      {
        id: 'iv-2',
        src: '/assets/about/about-3.png',
        alt: 'Electrofine recycling operations and collection vehicle team',
      },
      ...buildFolderSlots('iv', 'industrial-visits', 'Industrial Visits activity', 12),
    ],
  },
  {
    id: 'workshops-seminars',
    title: 'Workshops, Seminars and Collection Drives',
    items: [
      ...buildFolderSlots(
        'ws',
        'workshops-seminars',
        'Workshops, Seminars and Collection Drives activity',
        12
      ),
    ],
  },
];

export function GalleryPage() {
  const [selected, setSelected] = useState(null);
  const [missingSrcs, setMissingSrcs] = useState(() => new Set());

  const activeSection = useMemo(() => {
    if (!selected) return null;
    return GALLERY_ACTIVITIES.find((section) => section.id === selected.sectionId) || null;
  }, [selected]);

  const activeSectionItems = useMemo(() => {
    if (!activeSection) return [];
    return activeSection.items.filter((item) => !missingSrcs.has(item.src));
  }, [activeSection, missingSrcs]);

  const selectedIndex = useMemo(() => {
    if (!selected) return -1;
    return activeSectionItems.findIndex((item) => item.id === selected.itemId);
  }, [activeSectionItems, selected]);

  const activeItem = selectedIndex >= 0 ? activeSectionItems[selectedIndex] : null;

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
        setSelected(null);
      } else if (e.key === 'ArrowRight' && activeSectionItems.length > 1) {
        const nextIdx = (selectedIndex + 1) % activeSectionItems.length;
        setSelected({ sectionId: activeSection.id, itemId: activeSectionItems[nextIdx].id });
      } else if (e.key === 'ArrowLeft' && activeSectionItems.length > 1) {
        const prevIdx =
          (selectedIndex - 1 + activeSectionItems.length) % activeSectionItems.length;
        setSelected({ sectionId: activeSection.id, itemId: activeSectionItems[prevIdx].id });
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeItem, activeSection, activeSectionItems, selectedIndex]);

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
          {GALLERY_ACTIVITIES.map((activity) => {
            const visibleItems = activity.items.filter((item) => !missingSrcs.has(item.src));

            return (
              <section
                key={activity.id}
                className="gallery-activity-section"
                aria-labelledby={`gallery-heading-${activity.id}`}
              >
                <header className="gallery-activity-header">
                  <h2 id={`gallery-heading-${activity.id}`}>{activity.title}</h2>
                  {activity.subtitle && (
                    <p className="gallery-activity-subtitle">{activity.subtitle}</p>
                  )}
                </header>

                <div className="gallery-grid">
                  {visibleItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="gallery-grid-card"
                      aria-label={item.alt}
                      onClick={() =>
                        setSelected({ sectionId: activity.id, itemId: item.id })
                      }
                    >
                      <img
                        src={item.src}
                        alt={item.alt}
                        className="gallery-grid-img"
                        onError={() => handleImageMissing(item.src)}
                      />
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {activeItem && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.alt}
          onClick={() => setSelected(null)}
        >
          <div className="gallery-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="gallery-lightbox-close"
              onClick={() => setSelected(null)}
              aria-label="Close photo view"
            >
              ×
            </button>

            <div className="gallery-lightbox-media">
              <img src={activeItem.src} alt={activeItem.alt} />
            </div>

            {activeSectionItems.length > 1 && (
              <div className="gallery-lightbox-nav">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const prevIdx =
                      (selectedIndex - 1 + activeSectionItems.length) % activeSectionItems.length;
                    setSelected({
                      sectionId: activeSection.id,
                      itemId: activeSectionItems[prevIdx].id,
                    });
                  }}
                  aria-label="Previous photo"
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const nextIdx = (selectedIndex + 1) % activeSectionItems.length;
                    setSelected({
                      sectionId: activeSection.id,
                      itemId: activeSectionItems[nextIdx].id,
                    });
                  }}
                  aria-label="Next photo"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
