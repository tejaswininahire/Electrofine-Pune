import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';
import { useAuth } from '../hooks/useAuth';
import { ROLES } from '../utils/roles';
import { createPickupRequest, submitFeedback } from '../api/customer.api';
import { submitPublicInquiry } from '../api/public.api';
import { fetchCsrfToken } from '../api/auth.api';
import { getCsrfToken } from '../api/client';

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INITIAL_INQUIRY_FORM = {
  full_name: '',
  phone: '',
  email: '',
  address: '',
  waste_type: '',
  message: '',
  website: '',
};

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

  const [inquiryForm, setInquiryForm] = useState(INITIAL_INQUIRY_FORM);
  const [inqSubmitting, setInqSubmitting] = useState(false);
  const [inqError, setInqError] = useState('');
  const [inqSuccess, setInqSuccess] = useState('');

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

    const trimmedComment = comments.trim();
    if (!trimmedComment) {
      setFbError('Please enter your feedback comment.');
      return;
    }
    if (trimmedComment.length > 2000) {
      setFbError('Feedback comment must not exceed 2000 characters.');
      return;
    }

    setFbSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await submitFeedback({ rating, comment: trimmedComment });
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

  async function handleInquirySubmit(e) {
    e.preventDefault();
    if (inqSubmitting) return;
    setInqError('');
    setInqSuccess('');

    const full_name = inquiryForm.full_name.trim();
    const phone = inquiryForm.phone.trim();
    const email = inquiryForm.email.trim();
    const address = inquiryForm.address.trim();
    const waste_type = inquiryForm.waste_type.trim();
    const message = inquiryForm.message.trim();

    if (!full_name || full_name.length > 120) {
      setInqError('Please enter your full name (max 120 characters).');
      return;
    }
    if (!phone || !PHONE_REGEX.test(phone)) {
      setInqError('Please enter a valid phone number (7–20 characters).');
      return;
    }
    if (email && (!EMAIL_REGEX.test(email) || email.length > 255)) {
      setInqError('Please enter a valid email address or leave it blank.');
      return;
    }
    if (!address || address.length > 1000) {
      setInqError('Please enter your address or location.');
      return;
    }
    if (!waste_type || waste_type.length > 100) {
      setInqError('Please specify the e-waste type.');
      return;
    }
    if (!message || message.length > 2000) {
      setInqError('Please enter a brief message or description.');
      return;
    }

    setInqSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }
      const res = await submitPublicInquiry({
        full_name,
        phone,
        email,
        address,
        waste_type,
        message,
        website: inquiryForm.website,
      });
      if (res.ok && res.data?.status === 'success') {
        setInqSuccess(
          res.data.message || 'Your inquiry has been submitted. Our team will contact you shortly.'
        );
        setInquiryForm(INITIAL_INQUIRY_FORM);
      } else {
        setInqError(res.data?.message || 'Unable to submit inquiry. Please try again.');
      }
    } catch {
      setInqError('Unable to connect to the server. Please try again.');
    } finally {
      setInqSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <div className="pub-container contact-page">
        <section className="contact-hero-head">
          <span className="contact-eyebrow">Contact &amp; Pickup Support</span>
          <h1>Schedule Your E-Waste Pickup</h1>
          <p>
            Fill out the form below to request a free pickup service. Our team will contact you
            within 24 hours to confirm your collection schedule.
          </p>
        </section>

        <section className="pub-contact-grid">
          <div className="contact-card">
            <h2 className="contact-card-title">Pickup Request Form</h2>
            {!isCustomer ? (
              <div className="contact-auth-prompt">
                <div className="contact-auth-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <div>
                  <p className="contact-auth-title">Customer Account Required</p>
                  <p className="contact-auth-desc">
                    Please sign in with an Individual or Business account to submit a pickup
                    request and track your collection status.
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

          <div className="contact-card">
            <h2 className="contact-card-title">Our Collection Center</h2>
            <p className="subtitle" style={{ marginBottom: '16px' }}>
              Visit our nearest collection center to drop off your e-waste directly. We accept all
              types of electronic waste.
            </p>
            <div className="contact-map-frame">
              <iframe
                title="PCMC E-waste Recycling & Hobby Center Location"
                src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d967019.4349010258!2d72.73011142778121!3d18.77944176880901!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bc2b90049f6ed4f%3A0x8edadd1018485f31!2sPCMC%20E-waste%20recycling%20and%20plastic%20Recyling%20%26%20Hobby%20Center!5e0!3m2!1sen!2sin!4v1796921862833!5m2!1sen!2sin"
                className="pub-contact-map"
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
            <div className="contact-info-list">
              <div className="contact-info-item">
                <span className="contact-info-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                </span>
                <div>
                  <strong>Address</strong>
                  <p>JRRH+583, Khande Wasti, Pimpri Chinchwad New Twp Development Authority, Gavalinagar, Bhosari, Pimpri-Chinchwad, Maharashtra 411026</p>
                </div>
              </div>
              <div className="contact-info-item">
                <span className="contact-info-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </span>
                <div>
                  <strong>Phone</strong>
                  <p>+91 75888 64013 / +91 77150 56819</p>
                </div>
              </div>
              <div className="contact-info-item">
                <span className="contact-info-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </span>
                <div>
                  <strong>Hours</strong>
                  <p>Mon–Sat, 9:00 AM – 6:00 PM</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="pub-section" id="public-inquiry">
          <div className="pub-section-head center">
            <h2>Quick Pickup &amp; Contact Inquiry</h2>
            <p>
              Do not have an account or prefer a direct call? Submit your details below without
              registering and our team will reach out to assist you.
            </p>
          </div>

          <div className="contact-card contact-inquiry-card">
            <form onSubmit={handleInquirySubmit} noValidate className="auth-form">
              {inqError && (
                <div className="alert-error" role="alert">
                  {inqError}
                </div>
              )}
              {inqSuccess && (
                <div className="alert-success" role="status">
                  {inqSuccess}
                </div>
              )}

              <div
                aria-hidden="true"
                style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
              >
                <label htmlFor="inq-website">Website</label>
                <input
                  id="inq-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={inquiryForm.website}
                  onChange={(e) => setInquiryForm((p) => ({ ...p, website: e.target.value }))}
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="inq-full-name">Full Name</label>
                  <input
                    id="inq-full-name"
                    type="text"
                    value={inquiryForm.full_name}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, full_name: e.target.value }))}
                    placeholder="Enter your full name"
                    disabled={inqSubmitting}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="inq-phone">Phone Number</label>
                  <input
                    id="inq-phone"
                    type="tel"
                    value={inquiryForm.phone}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="e.g., +91 9876543210"
                    disabled={inqSubmitting}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="inq-email">Email Address (Optional)</label>
                  <input
                    id="inq-email"
                    type="email"
                    value={inquiryForm.email}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="you@example.com (optional)"
                    disabled={inqSubmitting}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="inq-waste-type">E-Waste Type</label>
                  <input
                    id="inq-waste-type"
                    type="text"
                    value={inquiryForm.waste_type}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, waste_type: e.target.value }))}
                    placeholder="e.g., Laptops, Monitors, Batteries"
                    disabled={inqSubmitting}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="inq-address">Address / Location</label>
                <textarea
                  id="inq-address"
                  rows={2}
                  value={inquiryForm.address}
                  onChange={(e) => setInquiryForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Enter your pickup address or locality"
                  disabled={inqSubmitting}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="inq-message">Message / Description</label>
                <textarea
                  id="inq-message"
                  rows={3}
                  value={inquiryForm.message}
                  onChange={(e) => setInquiryForm((p) => ({ ...p, message: e.target.value }))}
                  placeholder="Describe the items, approximate quantity, or preferred callback time..."
                  disabled={inqSubmitting}
                  required
                />
              </div>

              <button type="submit" className="btn btn-full" disabled={inqSubmitting}>
                {inqSubmitting ? 'Submitting Inquiry...' : 'Submit Inquiry'}
              </button>
            </form>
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

          <div className="contact-card contact-feedback-card">
            {!isCustomer ? (
              <div className="contact-auth-prompt">
                <div className="contact-auth-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                </div>
                <div>
                  <p className="contact-auth-title">Share Your Experience</p>
                  <p className="contact-auth-desc">
                    Sign in with your customer account to rate your experience and share feedback.
                  </p>
                  <Link to="/login" className="btn btn-sm">
                    Sign In to Give Feedback
                  </Link>
                </div>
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
