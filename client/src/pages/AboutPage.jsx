import { useRef } from 'react';
import { PublicLayout } from '../components/layout/PublicLayout';

// Place your 3 PNG images inside client/public/assets/about/
const ABOUT_IMAGES = [
  {
    src: '/assets/about/about-1.png',
    alt: 'Electrofine e-waste collection and facility',
  },
  {
    src: '/assets/about/about-2.png',
    alt: 'Responsible e-waste segregation process',
  },
  {
    src: '/assets/about/about-3.png',
    alt: 'Circular economy material recovery',
  },
];

const OBJECTIVES = [
  {
    key: 'awareness',
    title: 'Environmental Awareness',
    description:
      'To educate individuals and communities about the environmental and health risks associated with improper e-waste disposal.',
  },
  {
    key: 'collection',
    title: 'Structured Collection',
    description:
      'To provide a digital platform for systematic e-waste pickup requests and responsible collection processes.',
  },
  {
    key: 'recycling',
    title: 'Recycling & Segregation',
    description:
      'To demonstrate eco-friendly segregation and recycling workflows aligned with sustainability standards.',
  },
  {
    key: 'circular',
    title: 'Circular Economy',
    description:
      'To promote responsible consumption and material recovery, supporting circular economy principles.',
  },
];

const SDGS = [
  {
    code: 'SDG 9',
    src: '/assets/SDG-9.png',
    alt: 'SDG 9: Industry, Innovation and Infrastructure',
  },
  {
    code: 'SDG 11',
    src: '/assets/SDG-11.png',
    alt: 'SDG 11: Sustainable Cities and Communities',
  },
  {
    code: 'SDG 12',
    src: '/assets/SDG-12.png',
    alt: 'SDG 12: Responsible Consumption and Production',
  },
  {
    code: 'SDG 13',
    src: '/assets/SDG-13.png',
    alt: 'SDG 13: Climate Action',
  },
];

const CERTIFICATIONS = [
  { src: '/assets/iso.png', alt: 'ISO Certification', href: null },
  { src: '/assets/cpcb.png', alt: 'CPCB', href: '/certificates/cpcb.pdf' },
  { src: '/assets/mpcb.png', alt: 'MPCB', href: '/certificates/mpcb.pdf' },
  { src: '/assets/icegate.png', alt: 'ICEGATE', href: null },
  { src: '/assets/bmc.png', alt: 'BMC', href: '/certificates/BMC LOA.pdf' },
  { src: '/assets/pcmc.png', alt: 'PCMC', href: '/certificates/pcmc.pdf' },
  { src: '/assets/otabu.png', alt: 'OTABU', href: '/certificates/otabu.pdf' },
];

function MissionIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function VisionIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function ObjectiveIcon({ type }) {
  switch (type) {
    case 'awareness':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
    case 'collection':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
          <path d="M15 18H9" />
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
          <circle cx="17" cy="18" r="2" />
          <circle cx="7" cy="18" r="2" />
        </svg>
      );
    case 'recycling':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5" />
          <path d="M11 19h8.2a1.8 1.8 0 0 0 1.55-.89 1.77 1.77 0 0 0 0-1.78l-1.43-2.46" />
          <path d="m14 16-3 3 3 3" />
          <path d="M8.293 13.596 7.196 9.5 3.1 10.598" />
          <path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843" />
          <path d="m13.378 9.633 4.096 1.098 1.097-4.096" />
        </svg>
      );
    case 'circular':
    default:
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      );
  }
}

export function AboutPage() {
  const certTrackRef = useRef(null);

  function scrollCertifications(direction) {
    if (!certTrackRef.current) return;
    const step = Math.max(240, Math.round(certTrackRef.current.clientWidth * 0.55));
    certTrackRef.current.scrollBy({
      left: direction * step,
      behavior: 'smooth',
    });
  }

  return (
    <PublicLayout>
      <div className="pub-container about-page-container">
        <section className="pub-split-hero about-hero">
          <div className="pub-split-text about-split-text">
            <h1>Innovation in Recycling, Commitment to Sustainability</h1>
            <p>
              Electronic waste (e-waste) is one of the fastest-growing waste streams globally.
              Electrofine is an academic-industry inspired initiative focused on responsible
              e-waste collection, segregation, recycling, and impact visualization.
            </p>
            <p>
              Our platform demonstrates a complete lifecycle approach aligned with sustainability
              goals and circular economy principles.
            </p>
            <p>
              By integrating technology, awareness, and regulatory practices, Electrofine bridges
              the gap between households, institutions, and authorized recyclers — ensuring
              transparency, traceability, and measurable environmental impact.
            </p>
          </div>
          <div className="about-gallery-grid">
            {ABOUT_IMAGES.map((image, idx) => (
              <figure
                key={image.src}
                className={`about-gallery-item${idx === 0 ? ' about-gallery-item-featured' : ''}`}
              >
                <img src={image.src} alt={image.alt} />
              </figure>
            ))}
          </div>
        </section>

        <section className="pub-section">
          <div className="pub-section-head">
            <h2>Our Mission &amp; Vision</h2>
            <p>The principles that drive everything we do at Electrofine.</p>
          </div>
          <div className="pub-mv-grid">
            <article className="pub-mv-card about-hover-card">
              <div className="about-card-head">
                <span className="about-card-icon">
                  <MissionIcon />
                </span>
                <h3>Our Mission</h3>
              </div>
              <p>
                To lead the e-waste recycling industry by providing innovative, sustainable, and
                compliant solutions, ensuring the safe disposal and repurposing of electronic waste
                while minimizing environmental impact.
              </p>
            </article>
            <article className="pub-mv-card about-hover-card">
              <div className="about-card-head">
                <span className="about-card-icon">
                  <VisionIcon />
                </span>
                <h3>Our Vision</h3>
              </div>
              <p>
                To create a cleaner, greener future by promoting responsible e-waste management and
                fostering a circular economy that benefits society, businesses, and the environment.
              </p>
            </article>
          </div>
        </section>

        <section className="pub-section">
          <div className="pub-section-head center">
            <h2>Our Objectives</h2>
            <p>
              The core goals of Electrofine focus on sustainable e-waste management, academic
              learning, and environmental responsibility.
            </p>
          </div>
          <div className="pub-objectives-grid">
            {OBJECTIVES.map((obj) => (
              <article key={obj.title} className="pub-objective-card about-hover-card">
                <span className="about-card-icon about-card-icon-sm">
                  <ObjectiveIcon type={obj.key} />
                </span>
                <h3>{obj.title}</h3>
                <p>{obj.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="pub-section">
          <div className="pub-section-head center">
            <h2>UN Sustainable Development Goals</h2>
            <p>
              Electrofine aligns with the United Nations Sustainable Development Goals by addressing
              environmental protection and responsible consumption.
            </p>
          </div>
          <div className="pub-sdg-grid">
            {SDGS.map((sdg) => (
              <article key={sdg.code} className="pub-sdg-card about-sdg-image-card about-hover-card">
                <img src={sdg.src} alt={sdg.alt} />
              </article>
            ))}
          </div>
        </section>

        <section className="pub-section">
          <div className="about-cert-showcase">
            <div className="pub-section-head center about-cert-head">
              <h2>Certifications &amp; Compliance</h2>
              <p>Trust built on adherence to national and international environmental standards.</p>
            </div>
            <div className="about-cert-carousel">
              <button
                type="button"
                className="about-cert-nav about-cert-nav-prev"
                onClick={() => scrollCertifications(-1)}
                aria-label="Scroll certifications left"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>

              <div
                ref={certTrackRef}
                className="about-cert-track"
                role="region"
                aria-label="Certifications and compliance logos"
                tabIndex={0}
              >
                {CERTIFICATIONS.map((cert) =>
                  cert.href ? (
                    <a
                      key={cert.alt}
                      href={cert.href}
                      target="_blank"
                      rel="noreferrer"
                      className="about-cert-logo-item"
                      title={`View ${cert.alt} document`}
                    >
                      <img src={cert.src} alt={cert.alt} />
                    </a>
                  ) : (
                    <div key={cert.alt} className="about-cert-logo-item">
                      <img src={cert.src} alt={cert.alt} />
                    </div>
                  )
                )}
              </div>

              <button
                type="button"
                className="about-cert-nav about-cert-nav-next"
                onClick={() => scrollCertifications(1)}
                aria-label="Scroll certifications right"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
