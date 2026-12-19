import dns from 'node:dns';
import { MongoClient } from 'mongodb';

let client;
let database;

function configureDns() {
  const servers = (process.env.MONGODB_DNS_SERVERS || '')
    .split(',')
    .map((server) => server.trim())
    .filter(Boolean);

  if (servers.length) dns.setServers(servers);
}

export async function checkMongoDb() {
  if (!process.env.MONGODB_URI || !process.env.MONGODB_DB ||
      process.env.MONGODB_URI === 'YOUR_MONGODB_ATLAS_CONNECTION_STRING') {
    return { status: 'NOT_CONFIGURED' };
  }

  try {
    if (!client) {
      configureDns();
      client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
      await client.connect();
      database = client.db(process.env.MONGODB_DB);
    }

    const result = await client.db('admin').command({ ping: 1 });
    return {
      status: result.ok === 1 ? 'CONNECTED' : 'UNAVAILABLE',
      database: database.databaseName,
    };
  } catch (error) {
    console.error('MongoDB health check failed:', error.code || error.name, error.message);
    await client?.close().catch(() => {});
    client = undefined;
    database = undefined;
    return {
      status: 'UNAVAILABLE',
    };
  }
}

export async function getMongoDatabase() {
  if (!process.env.MONGODB_URI || !process.env.MONGODB_DB ||
      process.env.MONGODB_URI === 'YOUR_MONGODB_ATLAS_CONNECTION_STRING') {
    const error = new Error('MongoDB is not configured.');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }

  if (!client) {
    configureDns();
    client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
  }
  database = client.db(process.env.MONGODB_DB);
  return database;
}

export async function ensureMongoIndexes() {
  const db = await getMongoDatabase();
  await Promise.all([
    db.collection('service_requests').createIndex({ status: 1, priority: 1 }),
    db.collection('service_requests').createIndex({ requesterId: 1 }),
    db.collection('activity_logs').createIndex({ requestId: 1 }),
    db.collection('integration_events').createIndex({ eventId: 1 }, { unique: true }),
  ]);
  return db;
}

export async function closeMongoDb() {
  if (client) await client.close();
  client = undefined;
  database = undefined;
}

// TODO (STUDENT IMPLEMENTATION):
// Add collections, indexes, service-request operations, activity logs,
// integration events, and Change Streams without changing the API contract.