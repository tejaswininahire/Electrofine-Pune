import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';

const SERVICES = [
  {
    id: 'collection',
    category: 'collection',
    title: 'Collection & Logistics',
    short:
      'Scheduled doorstep pickups and safe transport to certified recycling facilities across Pune and Maharashtra.',
    features: [
      'Doorstep pickup scheduling',
      'GPS-tracked route optimisation',
      'Certified transport chain',
      'Same-week slots available',
    ],
  },
  {
    id: 'recycling',
    category: 'recycling',
    title: 'Recycling & Recovery',
    short:
      'Certified recycling processes for precious metals, industrial plastics, and hazardous battery materials.',
    features: [
      'Precious metal extraction',
      'Battery neutralisation',
      'Plastic & glass recovery',
      'Refurbishment pathways',
    ],
  },
  {
    id: 'audit',
    category: 'recycling',
    title: 'E-Waste Audit & Reporting',
    short:
      'End-to-end compliance reporting aligned with E-Waste (Management) Rules, 2022 and EPR obligations.',
    features: [
      'EPR compliance reports',
      'Chain-of-custody documentation',
      'CO₂ impact certificates',
      'Annual audit summaries',
    ],
  },
  {
    id: 'corporate',
    category: 'collection',
    title: 'Corporate Bulk Collection',
    short:
      'Tailored bulk e-waste collection programs for offices, IT departments, and industrial clients.',
    features: [
      'Bulk pickup coordination',
      'Asset destruction certificates',
      'Data sanitisation options',
      'Dedicated account manager',
    ],
  },
  {
    id: 'awareness',
    category: 'awareness',
    title: 'Awareness & Training',
    short:
      'Workshops and digital resources to educate employees, schools, and communities on responsible e-waste practices.',
    features: [
      'On-site workshops',
      'Digital learning modules',
      'School outreach programs',
      'Certification on completion',
    ],
  },
];

export function ServicesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SERVICES.filter((svc) => {
      if (category !== 'all' && svc.category !== category) return false;
      if (!q) return true;
      return (
        svc.title.toLowerCase().includes(q) ||
        svc.short.toLowerCase().includes(q) ||
        svc.features.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [search, category]);

  return (
    <PublicLayout>
      <div className="pub-container">
        <section className="pub-split-hero">
          <div className="pub-split-text">
            <h1>Our Services</h1>
            <p>
              We provide end-to-end e-waste solutions from doorstep collection to certified
              recycling. Every service is designed for transparency, traceability, and measurable
              environmental impact.
            </p>
            <p>
              Rooted in sustainability, our e-waste management services are designed to protect both
              people and the planet. By supporting SDG 3 (Good Health &amp; Well-Being), SDG 11
              (Sustainable Cities &amp; Communities), SDG 12 (Responsible Consumption &amp;
              Production), and SDG 13 (Climate Action), we transform electronic waste into an
              opportunity for environmental restoration and sustainable growth.
            </p>
          </div>
          <div className="pub-split-media">
            <img src="/assets/sdg.png" alt="UN Sustainable Development Goals" />
          </div>
        </section>

        <section className="pub-section" aria-labelledby="servicesHeading">
          <div className="pub-section-head">
            <h2 id="servicesHeading">What We Offer</h2>
            <p>Core service offerings — search or filter to find what you need.</p>
          </div>

          <div className="pub-controls-bar">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search services..."
              aria-label="Search services"
              className="pub-search-input"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter services by category"
              className="pub-filter-select"
            >
              <option value="all">All Categories</option>
              <option value="collection">Collection &amp; Logistics</option>
              <option value="recycling">Recycling &amp; Compliance</option>
              <option value="awareness">Awareness &amp; Training</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="empty-state-box">
              <p style={{ fontWeight: 600, marginBottom: '4px' }}>No services found</p>
              <p className="subtitle" style={{ marginBottom: 0 }}>
                Try a different search term or category.
              </p>
            </div>
          ) : (
            <div className="pub-services-grid">
              {filtered.map((svc) => (
                <article key={svc.id} className="pub-service-card">
                  <h3>{svc.title}</h3>
                  <p>{svc.short}</p>
                  <ul className="pub-feature-list">
                    {svc.features.map((feat) => (
                      <li key={feat}>{feat}</li>
                    ))}
                  </ul>
                  <div className="pub-service-actions">
                    <Link to="/contact" className="btn btn-sm">
                      Request Service
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </PublicLayout>
  );
}
