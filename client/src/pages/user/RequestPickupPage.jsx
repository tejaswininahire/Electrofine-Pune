import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { createPickupRequest } from '../../api/customer.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';
import { formatRequestId } from '../../utils/formatters';

const WASTE_TYPE_OPTIONS = [
  'Laptops & Computers',
  'Smartphones & Tablets',
  'Televisions & Monitors',
  'Home Appliances',
  'Batteries & Chargers',
  'Printers & Peripherals',
  'Cables & Circuit Boards',
  'Mixed E-Waste',
  'Other',
];

const INITIAL_FORM = {
  wasteTypeOption: '',
  customWasteType: '',
  quantity: '',
  address: '',
  phone: '',
};

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

function validateForm(form) {
  const errors = {};
  const resolvedWasteType =
    form.wasteTypeOption === 'Other'
      ? form.customWasteType.trim()
      : form.wasteTypeOption.trim();

  if (!resolvedWasteType) {
    errors.wasteType = 'Please select or specify a waste type.';
  } else if (resolvedWasteType.length > 100) {
    errors.wasteType = 'Waste type must not exceed 100 characters.';
  }

  const qty = Number(form.quantity);
  if (!form.quantity.toString().trim() || Number.isNaN(qty) || qty <= 0) {
    errors.quantity = 'Please enter a valid quantity greater than 0 kg.';
  } else if (qty > 100000) {
    errors.quantity = 'Quantity must not exceed 100,000 kg.';
  }

  const trimmedAddress = form.address.trim();
  if (!trimmedAddress) {
    errors.address = 'Pickup address is required.';
  } else if (trimmedAddress.length > 1000) {
    errors.address = 'Address must not exceed 1000 characters.';
  }

  const trimmedPhone = form.phone.trim();
  if (!trimmedPhone) {
    errors.phone = 'Contact phone number is required.';
  } else if (!PHONE_REGEX.test(trimmedPhone)) {
    errors.phone = 'Please enter a valid phone number (7–20 characters).';
  }

  return { errors, resolvedWasteType, qty, trimmedAddress, trimmedPhone };
}

export function RequestPickupPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [createdRequestId, setCreatedRequestId] = useState(null);

  const handleChange = (field) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    if (field === 'wasteTypeOption' || field === 'customWasteType') {
      setFieldErrors((prev) => ({ ...prev, wasteType: '' }));
    }
    setErrorMessage('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setErrorMessage('');
    setSuccessMessage('');
    setCreatedRequestId(null);

    const { errors, resolvedWasteType, qty, trimmedAddress, trimmedPhone } =
      validateForm(form);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const result = await createPickupRequest({
        waste_type: resolvedWasteType,
        quantity: qty,
        address: trimmedAddress,
        phone: trimmedPhone,
      });

      if (result.ok) {
        setSuccessMessage(
          result.data?.message || 'Pickup request submitted successfully.'
        );
        setCreatedRequestId(result.data?.request_id ?? null);
        setForm(INITIAL_FORM);
        setFieldErrors({});
      } else {
        setErrorMessage(
          result.data?.message ||
            'Unable to submit pickup request. Please check your details and try again.'
        );
      }
    } catch {
      setErrorMessage(
        'Network error while submitting your request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerLayout
      title="Request E-Waste Pickup"
      subtitle="Schedule a collection for your electronic waste items"
    >
      <section className="panel-card form-panel">
        {errorMessage && (
          <div className="alert alert-error" role="alert">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div className="alert alert-success" role="status">
            <p>
              {successMessage}
              {createdRequestId ? ` (${formatRequestId(createdRequestId)})` : ''}
            </p>
            <p className="alert-action-line">
              <Link to="/my-requests" className="text-link">
                View My Requests
              </Link>
            </p>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="waste-type">Waste Type</label>
            <select
              id="waste-type"
              name="wasteTypeOption"
              value={form.wasteTypeOption}
              onChange={handleChange('wasteTypeOption')}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.wasteType)}
            >
              <option value="">Select e-waste category</option>
              {WASTE_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            {fieldErrors.wasteType && form.wasteTypeOption !== 'Other' && (
              <span className="field-error">{fieldErrors.wasteType}</span>
            )}
          </div>

          {form.wasteTypeOption === 'Other' && (
            <div className="form-group">
              <label htmlFor="custom-waste-type">Specify Waste Type</label>
              <input
                id="custom-waste-type"
                name="customWasteType"
                type="text"
                maxLength={100}
                placeholder="e.g., Networking switches and routers"
                value={form.customWasteType}
                onChange={handleChange('customWasteType')}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.wasteType)}
              />
              {fieldErrors.wasteType && (
                <span className="field-error">{fieldErrors.wasteType}</span>
              )}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="quantity">Estimated Quantity (kg)</label>
            <input
              id="quantity"
              name="quantity"
              type="number"
              min="0.01"
              max="100000"
              step="0.01"
              placeholder="e.g., 12.5"
              value={form.quantity}
              onChange={handleChange('quantity')}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.quantity)}
            />
            {fieldErrors.quantity && (
              <span className="field-error">{fieldErrors.quantity}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="address">Pickup Address</label>
            <textarea
              id="address"
              name="address"
              rows={3}
              maxLength={1000}
              placeholder="Enter complete street address, apartment/unit, and landmarks"
              value={form.address}
              onChange={handleChange('address')}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.address)}
            />
            {fieldErrors.address && (
              <span className="field-error">{fieldErrors.address}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="phone">Contact Phone Number</label>
            <input
              id="phone"
              name="phone"
              type="tel"
              maxLength={20}
              placeholder="e.g., +91 9876543210"
              value={form.phone}
              onChange={handleChange('phone')}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.phone)}
            />
            {fieldErrors.phone && (
              <span className="field-error">{fieldErrors.phone}</span>
            )}
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Submitting Request...' : 'Submit Pickup Request'}
            </button>
          </div>
        </form>
      </section>
    </CustomerLayout>
  );
}
