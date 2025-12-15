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
    enum: ['student', 'tutor', 'admin', 'corporate'],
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
  },

  // Corporate account fields
  isCorporate: {
    type: Boolean,
    default: false
  },
  corporateDetails: {
    companyName: {
      type: String,
      trim: true
    },
    companyEmail: {
      type: String,
      lowercase: true,
      trim: true
    },
    companyPhone: {
      type: String,
      trim: true
    },
    companyAddress: {
      street: String,
      city: String,
      state: String,
      country: String,
      postalCode: String
    },
    taxId: {
      type: String,
      trim: true
    },
    registrationNumber: {
      type: String,
      trim: true
    },
    industry: {
      type: String,
      trim: true
    },
    website: {
      type: String,
      trim: true
    },
    billingEmail: {
      type: String,
      lowercase: true,
      trim: true
    },
    accountManager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User' // Reference to admin who manages this account
    }
  },

  // Corporate membership - for employees added to corporate account
  corporateAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User' // Reference to the corporate user who owns this account
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User' // Who added this user (corporate admin)
  },
  employeeId: {
    type: String,
    trim: true
  },
  department: {
    type: String,
    trim: true
  },
  position: {
    type: String,
    trim: true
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

// Method to check if user is corporate admin
userSchema.methods.isCorporateAdmin = function () {
  return this.role === 'corporate' && this.isCorporate === true;
};

// Method to check if user is corporate employee
userSchema.methods.isCorporateEmployee = function () {
  return this.corporateAccount !== null && this.corporateAccount !== undefined;
};

// Static method to get corporate team members
userSchema.statics.getCorporateTeamMembers = async function (corporateAccountId) {
  return this.find({
    corporateAccount: corporateAccountId,
    isActive: true
  }).select('-password');
};

// Static method to count team members
userSchema.statics.countTeamMembers = async function (corporateAccountId) {
  return this.countDocuments({
    corporateAccount: corporateAccountId,
    isActive: true
  });
};

// Index for corporate account lookups
userSchema.index({ corporateAccount: 1 });
userSchema.index({ isCorporate: 1 });
userSchema.index({ email: 1 });

module.exports = mongoose.model('User', userSchema);