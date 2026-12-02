// `npm run db:stop`: cleanly shut down the local MongoDB started by the API.
import 'dotenv/config';
import { MongoClient } from 'mongodb';

const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devx';
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 2000 });
try {
  await client.connect();
  await client.db('admin').command({ shutdown: 1 }).catch(() => {}); // connection drops as it shuts down
  console.log('Local MongoDB stopped.');
} catch {
  console.log('No MongoDB running at that address.');
} finally {
  await client.close().catch(() => {});
}
