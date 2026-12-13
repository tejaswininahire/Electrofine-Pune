import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../utils/roles';
import { fetchUserDashboard } from '../api/customer.api';

const CATEGORIES = [
  {
    category: 'Batteries',
    items: 'Li-ion, Lead-acid, Alkaline',
    method: 'Certified hazardous waste facility processing',
    rate: '85–90%',
  },
  {
    category: 'Mobile Devices',
    items: 'Phones, Tablets, Laptops',
    method: 'Component separation, precious metal extraction',
    rate: '75–80%',
  },
  {
    category: 'Cables & Wires',
    items: 'Chargers, USB cables, Power cords',
    method: 'Copper stripping, plastic recycling',
    rate: '90–95%',
  },
  {
    category: 'Displays',
    items: 'Monitors, TVs (CRT & LCD)',
    method: 'Glass recovery, panel recycling, hazardous material disposal',
    rate: '70–75%',
  },
  {
    category: 'Circuit Boards',
    items: 'PCBs, Motherboards',
    method: 'Precious metal extraction at certified facilities',
    rate: '80–85%',
  },
  {
    category: 'Appliances',
    items: 'Microwaves, Printers, Scanners',
    method: 'Bulk metal recovery, component salvage',
    rate: '70–75%',
  },
];

export function HomePage() {
  const { isAuthenticated, user } = useAuth();
  const role = String(user?.user_type || '').toLowerCase();
  const isCustomer =
    isAuthenticated && (role === ROLES.INDIVIDUAL || role === ROLES.BUSINESS);
  const pickupHref = isCustomer ? '/request-pickup' : '/contact';

  const [customerStats, setCustomerStats] = useState(null);

  useEffect(() => {
    if (!isCustomer) return undefined;
    let cancelled = false;
    fetchUserDashboard()
      .then((res) => {
        if (!cancelled && res.ok && res.data?.status === 'success' && res.data?.stats) {
          setCustomerStats(res.data.stats);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  return (
    <PublicLayout>
      <section className="pub-hero">
        <video
          className="pub-hero-video"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
        >
          <source src="/assets/hero-video.mp4" type="video/mp4" />
        </video>
        <div className="pub-hero-overlay" aria-hidden="true" />

        <div className="pub-hero-inner">
          <div className="pub-hero-left">
            <p className="pub-eyebrow">
              {isCustomer
                ? `Welcome Back, ${user?.first_name || 'Member'}`
                : 'Sustainable E-Waste Solutions'}
            </p>
            <h1 className="pub-hero-title">
              Transform Electronic Waste Into Environmental Impact
            </h1>
            <p className="pub-hero-desc">
              We turn electronic waste into environmental opportunities through smart collection, responsible recycling, and sustainable resource recovery—helping businesses and communities reduce their environmental footprint, protect natural resources, and drive the transition towards a cleaner, greener, and more sustainable tomorrow.
            </p>
            <div className="pub-hero-actions">
              <Link to={pickupHref} className="btn">
                Schedule Pickup
              </Link>
              {isCustomer ? (
                <Link to="/dashboard" className="btn btn-outline-green">
                  My Dashboard
                </Link>
              ) : (
                <Link to="/services" className="btn btn-outline-green">
                  Explore Services
                </Link>
              )}
            </div>
          </div>

          <div className="pub-hero-right">
            {isCustomer && customerStats ? (
              <div className="pub-stats-grid">
                <div className="pub-stat-card pub-stat-1">
                  <div className="pub-stat-label">Total Requests</div>
                  <div className="pub-stat-number">{customerStats.total_requests ?? 0}</div>
                  <div className="pub-stat-sub">Submitted Pickups</div>
                </div>
                <div className="pub-stat-card pub-stat-2">
                  <div className="pub-stat-label">E-Waste Recycled</div>
                  <div className="pub-stat-number">
                    {Number(customerStats.total_waste_kg || 0).toFixed(1)} kg
                  </div>
                  <div className="pub-stat-sub">Total Collected</div>
                </div>
                <div className="pub-stat-card pub-stat-3">
                  <div className="pub-stat-label">Completed Pickups</div>
                  <div className="pub-stat-number">{customerStats.completed_pickups ?? 0}</div>
                  <div className="pub-stat-sub">Verified Collections</div>
                </div>
                <div className="pub-stat-card pub-stat-4">
                  <div className="pub-stat-label">CO₂ Emissions Saved</div>
                  <div className="pub-stat-number">
                    {Number(customerStats.estimated_co2_saved_kg || 0).toFixed(1)} kg
                  </div>
                  <div className="pub-stat-sub">Environmental Impact</div>
                </div>
              </div>
            ) : (
              <div className="pub-stats-grid">
                <div className="pub-stat-card pub-stat-1">
                  <div className="pub-stat-label">Cables &amp; Wires</div>
                  <div className="pub-stat-number">90–95%</div>
                  <div className="pub-stat-sub">Material Recovery Rate</div>
                </div>
                <div className="pub-stat-card pub-stat-2">
                  <div className="pub-stat-label">Batteries</div>
                  <div className="pub-stat-number">85–90%</div>
                  <div className="pub-stat-sub">Certified Recovery Rate</div>
                </div>
                <div className="pub-stat-card pub-stat-3">
                  <div className="pub-stat-label">Circuit Boards</div>
                  <div className="pub-stat-number">80–85%</div>
                  <div className="pub-stat-sub">Precious Metal Recovery</div>
                </div>
                <div className="pub-stat-card pub-stat-4">
                  <div className="pub-stat-label">Mobile Devices</div>
                  <div className="pub-stat-number">75–80%</div>
                  <div className="pub-stat-sub">Component Recovery</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="pub-profile-banner">
        <h2>Company Business Profile</h2>
        <p>Learn more about our services, operations, and sustainability impact</p>
        <a
          href="/certificates/company-profile.pdf"
          target="_blank"
          rel="noreferrer"
          className="btn"
        >
          Download Profile
        </a>
      </section>

      <section className="pub-cta-section">
        <h2>Ready to Make an Impact?</h2>
        <p>
          Start your e-waste recycling journey today and contribute to a sustainable future
        </p>
        <div className="pub-cta-actions">
          <Link to={pickupHref} className="btn">
            Schedule Free Pickup
          </Link>
          <a
            href="https://electrofine.co.in/"
            target="_blank"
            rel="noreferrer"
            className="btn btn-outline-green"
          >
            Learn More
          </a>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-section-head center">
          <h2>E-Waste Categories We Handle</h2>
          <p>Professional handling for all types of electronic waste</p>
        </div>

        <div className="table-scroll pub-table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Common Items</th>
                <th>Processing Method</th>
                <th>Recovery Rate</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORIES.map((item) => (
                <tr key={item.category}>
                  <td>
                    <strong>{item.category}</strong>
                  </td>
                  <td>{item.items}</td>
                  <td>{item.method}</td>
                  <td>{item.rate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </PublicLayout>
  );
}
