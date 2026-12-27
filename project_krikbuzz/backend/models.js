const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
  points: { type: Number, default: 0 },
  exactHits: { type: Number, default: 0 },
  closeHits: { type: Number, default: 0 },
  streak: { type: Number, default: 0 }
}, { timestamps: true });

const matchSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  status: { type: String, enum: ['live', 'completed'], default: 'live' },
  format: { type: String, required: true },
  series: { type: String, required: true },
  title: { type: String, required: true },
  venue: { type: String, required: true },
  dateText: { type: String, required: true },
  teams: { type: [String], required: true },
  maxOvers: { type: Number, required: true },
  innings: { type: Number, default: 1 },
  battingTeam: { type: String, required: true },
  bowlingTeam: { type: String, required: true },
  target: { type: Number, default: null },
  lastSeq: { type: Number, default: 0 },
  syncedOverLimit: { type: Number, default: 0 },
  freeHit: { type: Boolean, default: false },
  inningsSummaries: { type: [mongoose.Schema.Types.Mixed], default: [] }
}, { timestamps: true, versionKey: false });

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  seq: { type: Number, required: true },
  innings: { type: Number, required: true },
  overNumber: { type: Number, required: true },
  ballInOver: { type: Number, required: true },
  overLabel: { type: String, required: true },
  batter: { type: String, required: true },
  nextStriker: { type: String, default: null },
  nextNonStriker: { type: String, default: null },
  bowler: { type: String, required: true },
  outcome: { type: String, required: true },
  batRuns: { type: Number, required: true },
  extraRuns: { type: Number, required: true },
  extraType: { type: String, default: null },
  totalRuns: { type: Number, required: true },
  isLegal: { type: Boolean, required: true },
  isWicket: { type: Boolean, required: true },
  isOverComplete: { type: Boolean, default: false },
  speedKmh: { type: Number, required: true },
  commentary: { type: String, default: '' },
  ts: { type: Number, required: true },
  dismissalText: { type: String, default: '' },
  archived: { type: Boolean, default: false }
}, { versionKey: false });
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, innings: 1, overNumber: 1, seq: 1 });

const predictionSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
  status: { type: String, enum: ['pending', 'scored'], default: 'pending' },
  actualRuns: { type: Number, default: null },
  points: { type: Number, default: 0 }
}, { timestamps: true });
predictionSchema.index({ matchId: 1, userId: 1, innings: 1, over: 1 }, { unique: true });

const chatSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  text: { type: String, required: true, maxlength: 500 },
  ts: { type: Number, required: true }
}, { timestamps: true, versionKey: false });

module.exports = {
  User: mongoose.models.User || mongoose.model('User', userSchema),
  Match: mongoose.models.Match || mongoose.model('Match', matchSchema),
  Ball: mongoose.models.Ball || mongoose.model('Ball', ballSchema),
  Prediction: mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema),
  ChatMessage: mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatSchema)
};
