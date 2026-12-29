const mongoose = require('mongoose');
const { mongoUri } = require('./env');

// Fail fast when MongoDB is down instead of silently waiting 10 s per query.
mongoose.set('bufferCommands', false);

async function connectDB(uri = mongoUri) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  } catch (err) {
    console.error('MongoDB connection FAILED.');
    console.error(`  Reason: ${err.message}`);
    console.error('  Check that MongoDB is running and that MONGODB_URI in backend/.env is correct.');
    throw err;
  }
}

module.exports = { connectDB };
