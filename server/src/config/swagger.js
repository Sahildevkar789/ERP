const swaggerJsdoc = require('swagger-jsdoc');
const env = require('./environment');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'RetailFlow ERP API',
      version: '1.0.0',
      description:
        'Multi-tenant SaaS-ready Retail & E-commerce ERP REST API documentation.',
    },
    servers: [
      {
        url: `http://localhost:${env.PORT}/api/v1`,
        description: 'Local development server',
      },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'accessToken',
        },
        csrfHeader: {
          type: 'apiKey',
          in: 'header',
          name: 'X-CSRF-Token',
        },
      },
    },
  },
  apis: ['./src/modules/**/*.routes.js', './src/app.js'],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
