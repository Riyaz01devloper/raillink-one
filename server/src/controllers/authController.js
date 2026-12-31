const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const AuditLog = require('../models/AuditLog');
const { AppError } = require('../middlewares/errorHandler');

const ACCESS_TOKEN_TTL = '15m';
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const REFRESH_COOKIE_NAME = 'raillink_refresh';

function hashRefreshToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function getRefreshCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    // Cross-origin Vercel <-> Render requires SameSite=None; Secure in production
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
    maxAge: REFRESH_TOKEN_TTL_MS,
  };
}

function issueAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      partnerId: user.partnerId ? user.partnerId.toString() : null,
    },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: ACCESS_TOKEN_TTL }
  );
}

async function createAndAttachRefreshToken(user, res) {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashRefreshToken(rawToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    expiresAt,
  });

  res.cookie(REFRESH_COOKIE_NAME, rawToken, getRefreshCookieOptions());
  return tokenHash;
}

async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email.toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      throw new AppError(
        409,
        'An account with this email already exists. Please log in instead.',
        'EMAIL_EXISTS',
        { email: 'An account with this email already exists.' }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'traveler',
    });

    const token = issueAccessToken(user);
    await createAndAttachRefreshToken(user, res);

    return res.status(201).json({
      success: true,
      data: {
        token,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: user.toSafeJSON(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'Incorrect email or password. Please try again.', 'INVALID_CREDENTIALS');
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      throw new AppError(401, 'Incorrect email or password. Please try again.', 'INVALID_CREDENTIALS');
    }

    const token = issueAccessToken(user);
    await createAndAttachRefreshToken(user, res);

    return res.status(200).json({
      success: true,
      data: {
        token,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: user.toSafeJSON(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function refreshSession(req, res, next) {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawToken) {
      throw new AppError(401, 'Your sign-in session has expired. Please log in again.', 'REFRESH_MISSING');
    }

    const tokenHash = hashRefreshToken(rawToken);
    const stored = await RefreshToken.findOne({ tokenHash });

    if (!stored) {
      res.clearCookie(REFRESH_COOKIE_NAME, { ...getRefreshCookieOptions(), maxAge: 0 });
      throw new AppError(401, 'Your sign-in session has expired. Please log in again.', 'REFRESH_INVALID');
    }

    // Reuse detection: if an already-revoked refresh token is replayed, revoke ALL sessions for this user
    if (stored.revokedAt) {
      await RefreshToken.updateMany(
        { userId: stored.userId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      await AuditLog.create({
        actorId: stored.userId,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        targetId: stored.userId.toString(),
        details: { revokedAllSessions: true },
      });
      res.clearCookie(REFRESH_COOKIE_NAME, { ...getRefreshCookieOptions(), maxAge: 0 });
      throw new AppError(
        401,
        'For your security, all sessions were signed out. Please log in again.',
        'REFRESH_REUSED'
      );
    }

    if (stored.expiresAt < new Date()) {
      res.clearCookie(REFRESH_COOKIE_NAME, { ...getRefreshCookieOptions(), maxAge: 0 });
      throw new AppError(401, 'Your sign-in session has expired. Please log in again.', 'REFRESH_EXPIRED');
    }

    const user = await User.findById(stored.userId);
    if (!user) {
      res.clearCookie(REFRESH_COOKIE_NAME, { ...getRefreshCookieOptions(), maxAge: 0 });
      throw new AppError(401, 'Please sign in again to continue.', 'UNAUTHORIZED');
    }

    // Rotate refresh token atomically
    const newHash = await createAndAttachRefreshToken(user, res);
    stored.revokedAt = new Date();
    stored.replacedByHash = newHash;
    await stored.save();

    const token = issueAccessToken(user);
    return res.status(200).json({
      success: true,
      data: {
        token,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: user.toSafeJSON(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (rawToken) {
      const tokenHash = hashRefreshToken(rawToken);
      const revoked = await RefreshToken.findOneAndUpdate(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { returnDocument: 'after' }
      );
      if (revoked) {
        await AuditLog.create({
          actorId: revoked.userId,
          action: 'USER_LOGOUT',
          targetId: revoked.userId.toString(),
          details: { revokedRefreshToken: true },
        });
      }
    }

    res.clearCookie(REFRESH_COOKIE_NAME, { ...getRefreshCookieOptions(), maxAge: 0 });
    return res.status(200).json({
      success: true,
      data: { loggedOut: true },
    });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    return res.status(200).json({
      success: true,
      data: {
        user: req.user.toSafeJSON(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  REFRESH_COOKIE_NAME,
  register,
  login,
  refreshSession,
  logout,
  me,
};
