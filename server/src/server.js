const http = require('http');
const app = require('./app');
const env = require('./config/environment');
const { connectDatabase, disconnectDatabase } = require('./config/database');

let server;

async function startServer() {
  await connectDatabase();

  server = http.createServer(app);

  server.listen(env.PORT, () => {
    console.log(
      `RetailFlow ERP server running in ${env.NODE_ENV} mode on port ${env.PORT}`
    );
  });
}

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
  shutdown('unhandledRejection').catch(() => process.exit(1));
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
