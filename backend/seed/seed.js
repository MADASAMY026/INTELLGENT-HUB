// Usage: npm run seed   (safe to run repeatedly: existing incidents and users are not duplicated)
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const Incident = require('../models/Incident');
const User = require('../models/User');
const { hashPassword } = require('../services/auth.service');
const incidents = require('./incidents');

const demoUsers = [
  {
    name: 'Admin User',
    email: 'admin@smartroot.dev',
    passwordHash: hashPassword('admin123'),
    role: 'Admin',
    isActive: true,
  },
  {
    name: 'Developer User',
    email: 'dev@smartroot.dev',
    passwordHash: hashPassword('dev123'),
    role: 'Developer',
    isActive: true,
  },
];

async function seed() {
  await connectDB();
  const ops = incidents.map((doc) => ({
    updateOne: { filter: { incidentId: doc.incidentId }, update: { $setOnInsert: doc }, upsert: true },
  }));
  const result = await Incident.bulkWrite(ops);

  const userOps = demoUsers.map((u) => ({
    updateOne: { filter: { email: u.email }, update: { $setOnInsert: u }, upsert: true },
  }));
  const userResult = await User.bulkWrite(userOps);

  const total = await Incident.countDocuments({ isSample: true });
  console.log(`Seed finished. Incidents: inserted ${result.upsertedCount}, skipped ${incidents.length - result.upsertedCount}.`);
  console.log(`Users: inserted ${userResult.upsertedCount}, skipped ${demoUsers.length - userResult.upsertedCount}.`);
  console.log(`Demonstration incidents in database: ${total}`);
}

seed()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Seed failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
