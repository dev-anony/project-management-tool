import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
        type: String,
        required: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
    },
    password: {
        type: String,
        required() { return !this.firebaseUid; },
    },
    firebaseUid: {
        type: String,
        unique: true,
        sparse: true,
    },
    lastLogin: {
        type: Date,
        default: Date.now,
    },
    isVerified: {
        type: Boolean,
        default: false,
    },
    resetPasswordToken: {
        type: String,
    },
    resetPasswordExpires: {
        type: Date,
    },
    verificationToken: {
        type: String,
    },
    verificationExpires: {
        type: Date,
    }
},
{ timestamps: true }
);

const User = mongoose.model("User", userSchema);
export default User;
