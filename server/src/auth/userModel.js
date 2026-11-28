import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    googleId: { type: String, unique: true, sparse: true },
    isAdult: { type: Boolean, required: true },
    isGuest: { type: Boolean, default: false },
    guestClearedAt: { type: Date, default: null },
  },
  { timestamps: true },
)

export const User = mongoose.model('User', userSchema)
