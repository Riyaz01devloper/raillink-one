const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const QRToken = require('../models/QRToken');

const QR_TTL_SECONDS = 15 * 60; // 15 minutes

function signPayload(itineraryId, legIds = []) {
  const expiresAt = new Date(Date.now() + QR_TTL_SECONDS * 1000);
  const nonce = crypto.randomBytes(8).toString('hex');

  const signedPayload = jwt.sign(
    {
      typ: 'raillink_dynamic_qr',
      itineraryId: itineraryId.toString(),
      legs: legIds.map((id) => id.toString()),
      nonce,
    },
    process.env.QR_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: QR_TTL_SECONDS,
    }
  );

  return { signedPayload, expiresAt, ttlSeconds: QR_TTL_SECONDS };
}

async function createQRToken({ itineraryId, legIds = [], session = null }) {
  const { signedPayload, expiresAt, ttlSeconds } = signPayload(itineraryId, legIds);
  const opts = session ? { session } : {};

  const [doc] = await QRToken.create(
    [
      {
        itineraryId,
        signedPayload,
        expiresAt,
        isRevoked: false,
      },
    ],
    opts
  );

  return {
    itineraryId: doc.itineraryId,
    signedPayload: doc.signedPayload,
    expiresAt: doc.expiresAt,
    isRevoked: doc.isRevoked,
    ttlSeconds,
  };
}

async function refreshQRToken({ itineraryId, legIds = [] }) {
  const { signedPayload, expiresAt, ttlSeconds } = signPayload(itineraryId, legIds);

  const updated = await QRToken.findOneAndUpdate(
    { itineraryId },
    {
      $set: {
        signedPayload,
        expiresAt,
        isRevoked: false,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  return {
    itineraryId: updated.itineraryId,
    signedPayload: updated.signedPayload,
    expiresAt: updated.expiresAt,
    isRevoked: updated.isRevoked,
    ttlSeconds,
  };
}

async function revokeQRToken(itineraryId, session = null) {
  const opts = session ? { session } : {};
  return QRToken.findOneAndUpdate(
    { itineraryId },
    { $set: { isRevoked: true } },
    { returnDocument: 'after', ...opts }
  );
}

function verifyQRPayload(token) {
  const decoded = jwt.verify(token, process.env.QR_SECRET, {
    algorithms: ['HS256'],
  });
  if (decoded.typ !== 'raillink_dynamic_qr' || !decoded.itineraryId) {
    const err = new Error('Invalid QR payload type');
    err.name = 'JsonWebTokenError';
    throw err;
  }
  return decoded;
}

module.exports = {
  QR_TTL_SECONDS,
  signPayload,
  createQRToken,
  refreshQRToken,
  revokeQRToken,
  verifyQRPayload,
};
