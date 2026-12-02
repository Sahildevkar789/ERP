const mongoose = require('mongoose');
const env = require('../config/environment');
const ApiError = require('./ApiError');
const { supportsTransactions } = require('../config/database');

async function runInTransaction(work) {
  if (!supportsTransactions()) {
    if (env.REQUIRE_TRANSACTIONS) {
      throw new ApiError(
        503,
        'Database ACID transactions require a MongoDB replica set'
      );
    }
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function sessionOptions(session) {
  return session ? { session } : {};
}

module.exports = {
  runInTransaction,
  sessionOptions,
};
