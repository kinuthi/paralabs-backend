const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const deviceSchema = new mongoose.Schema({
  deviceId: {
    type: String,
    required: true
  },
  deviceName: {
    type: String,
    default: 'Unknown Device'
  },
  deviceType: {
    type: String,
    default: 'unknown'
  },
  lastActive: {
    type: Date,
    default: Date.now
  },
  ipAddress: {
    type: String
  },
  userAgent: {
    type: String
  }
}, { _id: false });

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  phone: {
    type: String,
    trim: true
  },
  password: {
    type: String,
    required: true,
    minlength: 6
  },
  role: {
    type: String,
    enum: ['student', 'tutor', 'admin'],
    default: 'student'
  },
  emailVerified: {
    type: Boolean,
    default: false
  },
  phoneVerified: {
    type: Boolean,
    default: false
  },
  isActive: {
    type: Boolean,
    default: true
  },
  // Device tracking for students
  devices: {
    type: [deviceSchema],
    default: []
  },
  maxDevices: {
    type: Number,
    default: 2 // Only for students
  }
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function () {
  // Only hash if password is modified
  if (!this.isModified('password')) {
    return;
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Add device method
userSchema.methods.addDevice = async function (deviceInfo) {
  const { deviceId, deviceName, deviceType, ipAddress, userAgent } = deviceInfo;

  // Find existing device
  const existingDeviceIndex = this.devices.findIndex(
    d => d.deviceId === deviceId
  );

  if (existingDeviceIndex !== -1) {
    // Update existing device
    this.devices[existingDeviceIndex].lastActive = Date.now();
    this.devices[existingDeviceIndex].deviceName = deviceName || this.devices[existingDeviceIndex].deviceName;
    this.devices[existingDeviceIndex].ipAddress = ipAddress;
    this.devices[existingDeviceIndex].userAgent = userAgent;
  } else {
    // Check device limit for students only
    if (this.role === 'student' && this.devices.length >= this.maxDevices) {
      throw new Error(`Maximum ${this.maxDevices} devices allowed. Please remove a device first.`);
    }

    // Add new device
    this.devices.push({
      deviceId,
      deviceName: deviceName || 'Unknown Device',
      deviceType: deviceType || 'unknown',
      lastActive: Date.now(),
      ipAddress,
      userAgent
    });
  }

  await this.save();
  return this.devices;
};

// Remove device method
userSchema.methods.removeDevice = async function (deviceId) {
  this.devices = this.devices.filter(d => d.deviceId !== deviceId);
  await this.save();
  return this.devices;
};

// Check if device is authorized
userSchema.methods.isDeviceAuthorized = function (deviceId) {
  return this.devices.some(d => d.deviceId === deviceId);
};

module.exports = mongoose.model('User', userSchema);