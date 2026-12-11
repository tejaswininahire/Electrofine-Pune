import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../utils/roles';
import { createPickupRequest, submitFeedback } from '../api/customer.api';
import { fetchCsrfToken } from '../api/auth.api';
import { getCsrfToken } from '../api/client';

export function ContactPage() {
  const { isAuthenticated, user } = useAuth();
  const isCustomer =
    isAuthenticated &&
    (user?.user_type === ROLES.INDIVIDUAL || user?.user_type === ROLES.BUSINESS);

  const [pickupForm, setPickupForm] = useState({
    waste_type: '',
    quantity: '',
    address: '',
    phone: '',
  });
  const [pickupSubmitting, setPickupSubmitting] = useState(false);
  const [pickupError, setPickupError] = useState('');
  const [pickupSuccess, setPickupSuccess] = useState('');

  const [rating, setRating] = useState(0);
  const [comments, setComments] = useState('');
  const [fbSubmitting, setFbSubmitting] = useState(false);
  const [fbError, setFbError] = useState('');
  const [fbSuccess, setFbSuccess] = useState('');

  async function handlePickupSubmit(e) {
    e.preventDefault();
    setPickupError('');
    setPickupSuccess('');

    const qty = Number(pickupForm.quantity);
    if (!pickupForm.waste_type.trim() || !qty || qty <= 0 || !pickupForm.address.trim() || !pickupForm.phone.trim()) {
      setPickupError('Please fill in waste type, quantity (> 0), address, and contact phone.');
      return;
    }

    setPickupSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await createPickupRequest({
        waste_type: pickupForm.waste_type.trim(),
        quantity: qty,
        address: pickupForm.address.trim(),
        phone: pickupForm.phone.trim(),
      });
      if (res.ok && res.data?.status === 'success') {
        setPickupSuccess('Pickup request submitted! Our team will confirm your collection schedule.');
        setPickupForm({ waste_type: '', quantity: '', address: '', phone: '' });
      } else {
        setPickupError(res.data?.message || 'Unable to submit pickup request.');
      }
    } catch {
      setPickupError('Unable to connect to the server. Please try again.');
    } finally {
      setPickupSubmitting(false);
    }
  }

  async function handleFeedbackSubmit(e) {
    e.preventDefault();
    setFbError('');
    setFbSuccess('');

    if (rating < 1 || rating > 5) {
      setFbError('Please select a rating from 1 to 5 stars.');
      return;
    }

    setFbSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await submitFeedback({ rating, comments: comments.trim() });
      if (res.ok && res.data?.status === 'success') {
        setFbSuccess('Thank you for your feedback!');
        setRating(0);
        setComments('');
      } else {
        setFbError(res.data?.message || 'Unable to submit feedback.');
      }
    } catch {
      setFbError('Unable to connect to the server. Please try again.');
    } finally {
      setFbSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <div className="pub-container">
        <section className="pub-section-head">
          <h1>Schedule Your E-Waste Pickup</h1>
          <p>
            Fill out the form below to request a free pickup service. Our team will contact you
            within 24 hours to confirm your collection schedule.
          </p>
        </section>

        <section className="pub-contact-grid">
          <div className="portal-card">
            <h2 className="section-heading">Pickup Request Form</h2>
            {!isCustomer ? (
              <div className="status-panel" style={{ marginTop: '12px' }}>
                <p style={{ marginTop: 0 }}>
                  Please sign in with an Individual or Business account to submit a pickup request
                  and track your collection status.
                </p>
                <div className="action-row">
                  <Link to="/login" className="btn btn-sm">
                    Sign In
                  </Link>
                  <Link to="/register" className="btn btn-secondary btn-sm">
                    Register
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePickupSubmit} noValidate className="auth-form">
                {pickupError && (
                  <div className="alert-error" role="alert">
                    {pickupError}
                  </div>
                )}
                {pickupSuccess && (
                  <div className="alert-success" role="status">
                    {pickupSuccess}
                  </div>
                )}
                <div className="form-group">
                  <label htmlFor="contact-waste-type">Type of E-Waste</label>
                  <input
                    id="contact-waste-type"
                    type="text"
                    value={pickupForm.waste_type}
                    onChange={(e) =>
                      setPickupForm((p) => ({ ...p, waste_type: e.target.value }))
                    }
                    placeholder="e.g., Mobile, Laptop, Battery"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="contact-quantity">Approximate Quantity (kg)</label>
                  <input
                    id="contact-quantity"
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={pickupForm.quantity}
                    onChange={(e) =>
                      setPickupForm((p) => ({ ...p, quantity: e.target.value }))
                    }
                    placeholder="Approximate Quantity (kg)"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="contact-address">Complete Pickup Address</label>
                  <textarea
                    id="contact-address"
                    rows={3}
                    value={pickupForm.address}
                    onChange={(e) =>
                      setPickupForm((p) => ({ ...p, address: e.target.value }))
                    }
                    placeholder="Complete Pickup Address"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="contact-phone">Contact Phone Number</label>
                  <input
                    id="contact-phone"
                    type="tel"
                    value={pickupForm.phone}
                    onChange={(e) =>
                      setPickupForm((p) => ({ ...p, phone: e.target.value }))
                    }
                    placeholder="Enter your contact number"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-full" disabled={pickupSubmitting}>
                  {pickupSubmitting ? 'Submitting...' : 'Schedule Pickup'}
                </button>
              </form>
            )}
          </div>

          <div className="portal-card">
            <h2 className="section-heading">Our Collection Center</h2>
            <p className="subtitle" style={{ marginBottom: '14px' }}>
              Visit our nearest collection center to drop off your e-waste directly. We accept all
              types of electronic waste.
            </p>
            <iframe
              title="PCMC E-waste Recycling & Hobby Center Location"
              src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d967019.4349010258!2d72.73011142778121!3d18.77944176880901!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bc2b90049f6ed4f%3A0x8edadd1018485f31!2sPCMC%20E-waste%20recycling%20and%20plastic%20Recyling%20%26%20Hobby%20Center!5e0!3m2!1sen!2sin!4v1796921862833!5m2!1sen!2sin"
              className="pub-contact-map"
              style={{ border: 0 }}
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
            <div className="status-panel" style={{ marginTop: '14px', marginBottom: 0 }}>
              <p style={{ margin: '0 0 6px', fontSize: '0.92rem' }}>
                <strong>Address:</strong> At Vadgaon Budruk, Near Navale Bridge, Pune, Maharashtra
                411041
              </p>
              <p style={{ margin: '0 0 6px', fontSize: '0.92rem' }}>
                <strong>Phone:</strong> +91 75888 64013 / +91 77150 56819
              </p>
              <p style={{ margin: 0, fontSize: '0.92rem' }}>
                <strong>Hours:</strong> Mon–Sat, 9:00 AM – 6:00 PM
              </p>
            </div>
          </div>
        </section>

        <section className="pub-section">
          <div className="pub-section-head center">
            <h2>We Value Your Feedback</h2>
            <p>
              Your feedback helps us improve our services and create a better e-waste management
              experience for everyone in our community.
            </p>
          </div>

          <div className="portal-card" style={{ maxWidth: '680px', margin: '0 auto' }}>
            {!isCustomer ? (
              <div className="status-panel" style={{ marginBottom: 0 }}>
                <p style={{ marginTop: 0 }}>
                  Sign in with your customer account to rate your experience and share feedback.
                </p>
                <Link to="/login" className="btn btn-sm">
                  Sign In to Give Feedback
                </Link>
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit} noValidate className="auth-form">
                {fbError && (
                  <div className="alert-error" role="alert">
                    {fbError}
                  </div>
                )}
                {fbSuccess && (
                  <div className="alert-success" role="status">
                    {fbSuccess}
                  </div>
                )}
                <div className="form-group">
                  <span className="form-label-text">Rate Your Experience</span>
                  <div className="rating-group" role="group" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        className={`rating-btn ${rating === star ? 'active' : ''}`}
                        onClick={() => setRating(star)}
                      >
                        {star} ★
                      </button>
                    ))}
                  </div>
                </div>
                <div className="form-group">
                  <label htmlFor="contact-feedback">Share Your Thoughts</label>
                  <textarea
                    id="contact-feedback"
                    rows={4}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Tell us about your experience with Electrofine..."
                  />
                </div>
                <div className="action-row">
                  <button type="submit" className="btn" disabled={fbSubmitting}>
                    {fbSubmitting ? 'Submitting...' : 'Submit Feedback'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setRating(0);
                      setComments('');
                      setFbError('');
                      setFbSuccess('');
                    }}
                  >
                    Clear Form
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
