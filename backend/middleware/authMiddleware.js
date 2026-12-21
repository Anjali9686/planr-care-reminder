const jwt = require('jsonwebtoken');
const userQueries = require('../database/userQueries');
const { AppError } = require('./errorMiddleware');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is required.');
  }
  return secret;
}

function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return next(new AppError('Authentication required. Please log in.', 401));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError('Authentication token is missing.', 401));
    }

    let payload;
    try {
      payload = jwt.verify(token, getJwtSecret());
    } catch {
      return next(new AppError('Invalid or expired session token. Please log in again.', 401));
    }

    const user = userQueries.findUserById(payload.userId);
    if (!user) {
      return next(new AppError('User account no longer exists.', 401));
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  authenticate,
  getJwtSecret
};
