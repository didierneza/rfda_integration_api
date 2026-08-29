const app = require('./app');
const config = require('./config');

app.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`D-RNEC ⇄ RFDA integration API listening on port ${config.port}`);
  // eslint-disable-next-line no-console
  console.log(`Base path: ${config.basePath}`);
});
