const mongoose = require('mongoose');

let supportsTransactions = false;

async function connectDB(uri) {
  const mongoUri = uri || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 8000,
  });

  try {
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    supportsTransactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    supportsTransactions = false;
  }

  return {
    name: mongoose.connection.name,
    supportsTransactions,
  };
}

function canUseTransactions() {
  return supportsTransactions;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB, canUseTransactions };
