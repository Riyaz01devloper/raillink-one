const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { AppError } = require('../middlewares/errorHandler');

function issueSessionToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '24h' }
  );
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

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'traveler',
    });

    const token = issueSessionToken(user);
    return res.status(201).json({
      success: true,
      data: {
        token,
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

    const token = issueSessionToken(user);
    return res.status(200).json({
      success: true,
      data: {
        token,
        user: user.toSafeJSON(),
      },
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

module.exports = { register, login, me };
