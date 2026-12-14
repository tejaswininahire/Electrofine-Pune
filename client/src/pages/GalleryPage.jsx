import { useEffect, useMemo, useState } from 'react';
import galleryManifest from 'virtual:gallery-manifest';
import { PublicLayout } from '../components/layout/PublicLayout';

/**
 * Photographs are discovered automatically from client/public/gallery/:
 *   - client/public/gallery/five-years-of-excellence/
 *   - client/public/gallery/industrial-visits-awareness/
 *   - client/public/gallery/workshops-seminars/
 * Supported format: .webp
 */
const GALLERY_SECTIONS = [
  {
    id: 'five-years-of-excellence',
    title: "Electrofine's Excellence in Every Spark.",
    subtitle: 'Celebrating 5 Years of Leading the Charge.',
  },
  {
    id: 'industrial-visits-awareness',
    title: 'Industrial Visits & Awareness Programs',
    subtitle: 'Inspiring Awareness, Building Knowledge, and Promoting Responsible E-Waste Management.',
  },
  {
    id: 'workshops-seminars',
    title: 'Workshops, Seminars and Collection Drives',
    subtitle: 'Turning Knowledge into Action for a Cleaner and More Sustainable Tomorrow.',
  },
];

function buildActivities(manifest) {
  return GALLERY_SECTIONS.map((section) => {
    const urls = Array.isArray(manifest?.[section.id]) ? manifest[section.id] : [];
    return {
      ...section,
      items: urls.map((src, idx) => ({
        id: `${section.id}-${idx + 1}`,
        src,
        alt: `${section.title} photograph ${idx + 1}`,
      })),
    };
  });
}

export function GalleryPage() {
  const [manifest, setManifest] = useState(galleryManifest);
  const [selected, setSelected] = useState(null);
  const [missingSrcs, setMissingSrcs] = useState(() => new Set());

  useEffect(() => {
    let cancelled = false;
    fetch('/gallery-manifest.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === 'object') {
          setManifest(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const activities = useMemo(() => buildActivities(manifest), [manifest]);

  const activeSection = useMemo(() => {
    if (!selected) return null;
    return activities.find((section) => section.id === selected.sectionId) || null;
  }, [activities, selected]);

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
          {activities.map((activity) => {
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
