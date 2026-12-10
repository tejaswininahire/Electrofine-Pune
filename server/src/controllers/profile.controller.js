const { updateUserProfile } = require('../services/profile.service');

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

function getProfile(req, res) {
  return res.status(200).json({
    status: 'success',
    user: req.user,
  });
}

async function patchProfile(req, res, next) {
  try {
    const body = req.body || {};

    if (
      body.email !== undefined ||
      body.user_type !== undefined ||
      body.role !== undefined
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Email and account role cannot be modified.',
      });
    }

    const first_name = typeof body.first_name === 'string' ? body.first_name.trim() : '';
    const last_name = typeof body.last_name === 'string' ? body.last_name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';

    const errors = [];
    if (!first_name || first_name.length > 100) {
      errors.push('First name is required (max 100 characters)');
    }
    if (!last_name || last_name.length > 100) {
      errors.push('Last name is required (max 100 characters)');
    }
    if (!phone || !PHONE_REGEX.test(phone)) {
      errors.push('Valid phone number is required');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: errors.join(', '),
      });
    }

    const updatedUser = await updateUserProfile(
      req.user,
      { first_name, last_name, phone },
      req.ip,
      req.app.locals.profileDeps || {}
    );

    if (req.session) {
      req.session.firstName = updatedUser.first_name;
      req.session.lastName = updatedUser.last_name;
      await new Promise((resolve, reject) => {
        req.session.save((err) => (err ? reject(err) : resolve()));
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Profile updated successfully.',
      user: updatedUser,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getProfile,
  patchProfile,
};
