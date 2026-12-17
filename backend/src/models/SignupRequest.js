import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: String,
  digest: { type: String, required: true, unique: true },
  requestedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model('SignupRequest', schema);
