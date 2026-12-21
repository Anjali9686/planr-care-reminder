const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const userQueries = require('../database/userQueries');
const { AppError } = require('../middleware/errorMiddleware');
const { getJwtSecret } = require('../middleware/authMiddleware');
const { isValidTimeZone } = require('../services/reminderService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signToken(userId) {
  return jwt.sign({ userId }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
}

async function register(req, res, next) {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword =
      req.body.confirmPassword !== undefined ? String(req.body.confirmPassword) : undefined;
    const timezone = typeof req.body.timezone === 'string' ? req.body.timezone.trim() : '';

    if (name.length < 2 || name.length > 100) {
      return next(new AppError('Name must be between 2 and 100 characters.', 400));
    }

    if (!EMAIL_REGEX.test(email)) {
      return next(new AppError('Please provide a valid email address.', 400));
    }

    if (password.length < 6 || password.length > 128) {
      return next(new AppError('Password must be between 6 and 128 characters.', 400));
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return next(new AppError('Password and confirm password do not match.', 400));
    }

    if (timezone && !isValidTimeZone(timezone)) {
      return next(new AppError('Invalid timezone identifier.', 400));
    }

    const existing = userQueries.findUserByEmail(email);
    if (existing) {
      return next(new AppError('An account with this email already exists.', 409));
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = userQueries.createUser({
      name,
      email,
      passwordHash,
      timezone: timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata'
    });

    const token = signToken(user.id);
    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      user
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!EMAIL_REGEX.test(email) || !password) {
      return next(new AppError('Email and password are required.', 400));
    }

    const userWithHash = userQueries.findUserByEmail(email);
    if (!userWithHash) {
      return next(new AppError('Invalid email or password.', 401));
    }

    const valid = await bcrypt.compare(password, userWithHash.password_hash);
    if (!valid) {
      return next(new AppError('Invalid email or password.', 401));
    }

    const safeUser = userQueries.findUserById(userWithHash.id);
    const token = signToken(safeUser.id);

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: safeUser
    });
  } catch (err) {
    return next(err);
  }
}

function logout(req, res) {
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.'
  });
}

function getProfile(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user
  });
}

function updateProfile(req, res, next) {
  try {
    const timezone = typeof req.body.timezone === 'string' ? req.body.timezone.trim() : '';
    if (!timezone || !isValidTimeZone(timezone)) {
      return next(new AppError('Please provide a valid IANA timezone (e.g. Asia/Kolkata).', 400));
    }

    const updated = userQueries.updateUserTimezone(req.user.id, timezone);
    return res.status(200).json({
      success: true,
      message: 'Profile timezone updated.',
      user: updated
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  logout,
  getProfile,
  updateProfile
};
