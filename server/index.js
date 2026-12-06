import { app } from './app.js';
import { init } from './db.js';

const missing = ['DATABASE_URL', 'JWT_SECRET'].filter((k) => !process.env[k]);
if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);

await init();
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Still Good API on port ${port}`));
