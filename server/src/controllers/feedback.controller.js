const { submitFeedback } = require('../services/feedback.service');
const { parseStrictNumber } = require('../utils/validators');

async function createFeedback(req, res, next) {
  try {
    const body = req.body || {};
    const ratingNum = parseStrictNumber(body.rating);
    const rawComment =
      typeof body.comment === 'string'
        ? body.comment
        : typeof body.comments === 'string'
          ? body.comments
          : '';
    const comments = rawComment.trim();

    const errors = [];
    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      errors.push('Rating must be an integer between 1 and 5');
    }
    if (!comments) {
      errors.push('Comment is required');
    } else if (comments.length > 2000) {
      errors.push('Comment must be 2000 characters or fewer');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const result = await submitFeedback(
      req.user,
      { rating: ratingNum, comments },
      req.ip,
      req.app.locals.feedbackDeps || {}
    );

    return res.status(201).json({
      status: 'success',
      message: 'Thank you! Your feedback has been submitted successfully.',
      feedback_id: result.feedback_id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createFeedback,
};
