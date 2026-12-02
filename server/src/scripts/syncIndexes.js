const { connectDatabase, disconnectDatabase, supportsTransactions } = require('../config/database');
const models = require('../models');

async function syncAllIndexes() {
  await connectDatabase();
  const modelEntries = Object.entries(models);
  for (const [name, Model] of modelEntries) {
    if (Model && typeof Model.syncIndexes === 'function') {
      await Model.syncIndexes();
      console.log(`Synced indexes for ${name}`);
    }
  }
  console.log(`Replica set transactions supported: ${supportsTransactions()}`);
  await disconnectDatabase();
}

if (require.main === module) {
  syncAllIndexes()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Failed to sync indexes:', err);
      process.exit(1);
    });
}

module.exports = { syncAllIndexes };
