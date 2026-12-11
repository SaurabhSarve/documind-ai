import express from 'express';

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`DocuMind API listening on port ${port}`);
  });
}

export default app;
