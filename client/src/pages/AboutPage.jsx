import { PublicLayout } from '../components/layout/PublicLayout';

const OBJECTIVES = [
  {
    title: 'Environmental Awareness',
    description:
      'To educate individuals and communities about the environmental and health risks associated with improper e-waste disposal.',
  },
  {
    title: 'Structured Collection',
    description:
      'To provide a digital platform for systematic e-waste pickup requests and responsible collection processes.',
  },
  {
    title: 'Recycling & Segregation',
    description:
      'To demonstrate eco-friendly segregation and recycling workflows aligned with sustainability standards.',
  },
  {
    title: 'Circular Economy',
    description:
      'To promote responsible consumption and material recovery, supporting circular economy principles.',
  },
];

const SDGS = [
  { code: 'SDG 3', title: 'Good Health & Well-Being' },
  { code: 'SDG 11', title: 'Sustainable Cities & Communities' },
  { code: 'SDG 12', title: 'Responsible Consumption & Production' },
  { code: 'SDG 13', title: 'Climate Action' },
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

export function AboutPage() {
  return (
    <PublicLayout>
      <div className="pub-container">
        <section className="pub-split-hero">
          <div className="pub-split-text">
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
          <div className="pub-split-media">
            <img src="/assets/lg.png" alt="Electrofine Recycling Logo" />
          </div>
        </section>

        <section className="pub-section">
          <div className="pub-section-head">
            <h2>Our Mission &amp; Vision</h2>
            <p>The principles that drive everything we do at Electrofine.</p>
          </div>
          <div className="pub-mv-grid">
            <article className="pub-mv-card">
              <h3>Our Mission</h3>
              <p>
                To lead the e-waste recycling industry by providing innovative, sustainable, and
                compliant solutions, ensuring the safe disposal and repurposing of electronic waste
                while minimizing environmental impact.
              </p>
            </article>
            <article className="pub-mv-card">
              <h3>Our Vision</h3>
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
              <article key={obj.title} className="pub-objective-card">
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
              <article key={sdg.code} className="pub-sdg-card">
                <h3>{sdg.code}</h3>
                <p>{sdg.title}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="pub-section">
          <div className="pub-section-head center">
            <h2>Certifications &amp; Compliance</h2>
            <p>Trust built on adherence to national and international environmental standards.</p>
          </div>
          <div className="pub-cert-row">
            {CERTIFICATIONS.map((cert) =>
              cert.href ? (
                <a
                  key={cert.alt}
                  href={cert.href}
                  target="_blank"
                  rel="noreferrer"
                  className="pub-cert-item"
                >
                  <img src={cert.src} alt={cert.alt} />
                </a>
              ) : (
                <div key={cert.alt} className="pub-cert-item">
                  <img src={cert.src} alt={cert.alt} />
                </div>
              )
            )}
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
