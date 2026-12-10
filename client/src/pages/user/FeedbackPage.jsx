import { useState } from 'react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { submitFeedback } from '../../api/customer.api';
import { fetchCsrfToken } from '../../api/auth.api';
import { getCsrfToken } from '../../api/client';

const MAX_COMMENT_LENGTH = 2000;

const RATING_OPTIONS = [
  { value: 1, label: '1 - Poor' },
  { value: 2, label: '2 - Fair' },
  { value: 3, label: '3 - Good' },
  { value: 4, label: '4 - Very Good' },
  { value: 5, label: '5 - Excellent' },
];

export function FeedbackPage() {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const validate = () => {
    const errors = {};
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.rating = 'Please select a rating between 1 and 5.';
    }
    const trimmed = comment.trim();
    if (!trimmed) {
      errors.comment = 'Please enter your feedback comment.';
    } else if (trimmed.length > MAX_COMMENT_LENGTH) {
      errors.comment = `Comment must not exceed ${MAX_COMMENT_LENGTH} characters.`;
    }
    return { errors, trimmed };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setErrorMessage('');
    setSuccessMessage('');

    const { errors, trimmed } = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (!getCsrfToken()) {
        await fetchCsrfToken();
      }

      const result = await submitFeedback({
        rating,
        comment: trimmed,
      });

      if (result.ok) {
        setSuccessMessage(
          result.data?.message || 'Thank you for your feedback!'
        );
        setRating(0);
        setComment('');
        setFieldErrors({});
      } else {
        setErrorMessage(
          result.data?.message || 'Unable to submit feedback. Please try again.'
        );
      }
    } catch {
      setErrorMessage(
        'Network error while submitting feedback. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerLayout
      title="Share Feedback"
      subtitle="Help us improve our e-waste collection and recycling service"
    >
      <section className="panel-card form-panel">
        {errorMessage && (
          <div className="alert alert-error" role="alert">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div className="alert alert-success" role="status">
            {successMessage}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <span className="form-label-text" id="rating-group-label">
              Service Rating (1 to 5)
            </span>
            <div
              className="rating-group"
              role="radiogroup"
              aria-labelledby="rating-group-label"
            >
              {RATING_OPTIONS.map((option) => {
                const selected = rating === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`rating-btn${selected ? ' active' : ''}`}
                    disabled={submitting}
                    onClick={() => {
                      setRating(option.value);
                      setFieldErrors((prev) => ({ ...prev, rating: '' }));
                      setErrorMessage('');
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {fieldErrors.rating && (
              <span className="field-error">{fieldErrors.rating}</span>
            )}
          </div>

          <div className="form-group">
            <div className="label-counter-row">
              <label htmlFor="feedback-comment">Your Comments</label>
              <span className="char-counter">
                {comment.length} / {MAX_COMMENT_LENGTH} characters
              </span>
            </div>
            <textarea
              id="feedback-comment"
              name="comment"
              rows={5}
              maxLength={MAX_COMMENT_LENGTH}
              placeholder="Tell us about your pickup experience, collector service, or suggestions..."
              value={comment}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.comment)}
              onChange={(event) => {
                setComment(event.target.value);
                setFieldErrors((prev) => ({ ...prev, comment: '' }));
                setErrorMessage('');
              }}
            />
            {fieldErrors.comment && (
              <span className="field-error">{fieldErrors.comment}</span>
            )}
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Submitting Feedback...' : 'Submit Feedback'}
            </button>
          </div>
        </form>
      </section>
    </CustomerLayout>
  );
}
