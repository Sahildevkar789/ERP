const mongoose = require('mongoose');
const env = require('./environment');

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let replicaSetSupported = false;

function isValidMongoUri(uri) {
  return (
    typeof uri === 'string' &&
    (uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://'))
  );
}

function getDbStatus() {
  return READY_STATES[mongoose.connection.readyState] || 'unknown';
}

function supportsTransactions() {
  return replicaSetSupported;
}

function getTransactionCapability() {
  return {
    transactionsSupported: replicaSetSupported,
    topology: replicaSetSupported ? 'replica_set' : 'standalone',
  };
}

async function detectReplicaSet() {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      replicaSetSupported = false;
      return false;
    }
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    replicaSetSupported = Boolean(info && info.setName);
    return replicaSetSupported;
  } catch {
    replicaSetSupported = false;
    return false;
  }
}

async function connectDatabase(uri = env.MONGODB_URI) {
  if (!isValidMongoUri(uri)) {
    throw new Error(
      'Invalid MONGODB_URI format. Must start with mongodb:// or mongodb+srv://'
    );
  }

  mongoose.set('strictQuery', true);

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    await detectReplicaSet();
    if (env.REQUIRE_TRANSACTIONS && !replicaSetSupported) {
      await mongoose.connection.close();
      replicaSetSupported = false;
      throw new Error(
        'REQUIRE_TRANSACTIONS=true requires a MongoDB replica set (Atlas / rs.initiate), but standalone topology was detected'
      );
    }
    if (env.NODE_ENV !== 'test') {
      console.log(`MongoDB connected: ${conn.connection.host}`);
      if (!replicaSetSupported) {
        console.warn(
          'MongoDB standalone topology detected: multi-document ACID transactions are NOT supported (configure a MongoDB replica set for production).'
        );
      }
    }
    return conn;
  } catch (error) {
    if (env.NODE_ENV === 'production') {
      throw error;
    }
    console.warn(
      `MongoDB connection warning (${env.NODE_ENV}): ${error.message}. Server will continue without an active DB connection.`
    );
    return null;
  }
}

async function disconnectDatabase() {
  replicaSetSupported = false;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  getDbStatus,
  isValidMongoUri,
  supportsTransactions,
  getTransactionCapability,
  detectReplicaSet,
};
