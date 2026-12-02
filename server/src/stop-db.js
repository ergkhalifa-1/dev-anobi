// `npm run db:stop`: cleanly shut down the local MongoDB started by the API.
import 'dotenv/config';
import mongoose from 'mongoose';

const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devx';
try {
  const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 2000 }).asPromise();
  await conn.db.admin().command({ shutdown: 1 }).catch(() => {}); // the connection drops as it shuts down
  console.log('Local MongoDB stopped.');
  await conn.close().catch(() => {});
} catch {
  console.log('No MongoDB running at that address.');
}
