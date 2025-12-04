const axios = require('axios');
const OTP = require('../models/OTP');

// Generate 6-digit OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Send OTP via Brevo Email
const sendOTPEmail = async (email, otp, type) => {
  try {
    const brevoApiKey = process.env.BREVO_API_KEY;
    
    if (!brevoApiKey) {
      console.error('BREVO_API_KEY not configured');
      return { success: false, error: 'Email service not configured' };
    }

    let subject, htmlContent;
    
    if (type === 'registration') {
      subject = 'Verify Your Email - Cleaning School Kenya';
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #2E7D32 0%, #66BB6A 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .otp-box { background: white; border: 2px dashed #2E7D32; padding: 20px; text-align: center; margin: 20px 0; border-radius: 8px; }
            .otp-code { font-size: 32px; font-weight: bold; color: #2E7D32; letter-spacing: 5px; }
            .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
            .button { display: inline-block; padding: 12px 30px; background: #2E7D32; color: white; text-decoration: none; border-radius: 5px; margin: 10px 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Welcome to Cleaning School Kenya!</h1>
              <p>Verify your email to get started</p>
            </div>
            <div class="content">
              <h2>Email Verification</h2>
              <p>Thank you for registering with Cleaning School Kenya. To complete your registration, please use the OTP code below:</p>
              
              <div class="otp-box">
                <p style="margin: 0; font-size: 14px; color: #666;">Your OTP Code</p>
                <div class="otp-code">${otp}</div>
                <p style="margin: 10px 0 0 0; font-size: 12px; color: #999;">Valid for 10 minutes</p>
              </div>
              
              <p><strong>Important:</strong></p>
              <ul>
                <li>This OTP is valid for 10 minutes only</li>
                <li>Do not share this code with anyone</li>
                <li>If you didn't request this, please ignore this email</li>
              </ul>
              
              <p>Best regards,<br>Cleaning School Kenya Team</p>
            </div>
            <div class="footer">
              <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
              <p>This is an automated email. Please do not reply.</p>
            </div>
          </div>
        </body>
        </html>
      `;
    } else if (type === 'forgot_password') {
      subject = 'Password Reset OTP - Cleaning School Kenya';
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #D32F2F 0%, #F44336 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .otp-box { background: white; border: 2px dashed #D32F2F; padding: 20px; text-align: center; margin: 20px 0; border-radius: 8px; }
            .otp-code { font-size: 32px; font-weight: bold; color: #D32F2F; letter-spacing: 5px; }
            .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
            .warning { background: #FFF3CD; border-left: 4px solid #FFC107; padding: 12px; margin: 15px 0; border-radius: 4px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Password Reset Request</h1>
              <p>Reset your password securely</p>
            </div>
            <div class="content">
              <h2>Password Reset OTP</h2>
              <p>We received a request to reset your password. Use the OTP code below to proceed:</p>
              
              <div class="otp-box">
                <p style="margin: 0; font-size: 14px; color: #666;">Your OTP Code</p>
                <div class="otp-code">${otp}</div>
                <p style="margin: 10px 0 0 0; font-size: 12px; color: #999;">Valid for 10 minutes</p>
              </div>
              
              <div class="warning">
                <strong>⚠️ Security Alert:</strong><br>
                If you didn't request a password reset, please ignore this email and ensure your account is secure.
              </div>
              
              <p><strong>Important:</strong></p>
              <ul>
                <li>This OTP expires in 10 minutes</li>
                <li>Never share this code with anyone</li>
                <li>Our team will never ask for your OTP</li>
              </ul>
              
              <p>Best regards,<br>Cleaning School Kenya Team</p>
            </div>
            <div class="footer">
              <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
              <p>This is an automated email. Please do not reply.</p>
            </div>
          </div>
        </body>
        </html>
      `;
    }

    const response = await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: {
          name: 'Cleaning School Kenya',
          email: process.env.BREVO_SENDER_EMAIL || 'noreply@cleaningschool.co.ke'
        },
        to: [
          {
            email: email,
            name: email.split('@')[0]
          }
        ],
        subject: subject,
        htmlContent: htmlContent
      },
      {
        headers: {
          'api-key': brevoApiKey,
          'Content-Type': 'application/json',
          'accept': 'application/json'
        }
      }
    );

    console.log('Brevo email sent successfully:', response.data);
    return { success: true, messageId: response.data.messageId };
  } catch (error) {
    console.error('Error sending email via Brevo:', error.response?.data || error.message);
    return { success: false, error: error.message };
  }
};

// Send OTP via OnFon Mobile SMS
const sendOTPSMS = async (phone, otp, type) => {
  try {
    const onfonApiKey = process.env.ONFON_API_KEY;
    const onfonClientId = process.env.ONFON_CLIENT_ID;
    const onfonSenderId = process.env.ONFON_SENDER_ID || 'CleanSchool';
    
    if (!onfonApiKey || !onfonClientId) {
      console.error('OnFon credentials not configured');
      return { success: false, error: 'SMS service not configured' };
    }

    // Format phone number (ensure it starts with 254 for Kenya)
    let formattedPhone = phone.replace(/\s+/g, '');
    if (formattedPhone.startsWith('0')) {
      formattedPhone = '254' + formattedPhone.substring(1);
    } else if (formattedPhone.startsWith('+')) {
      formattedPhone = formattedPhone.substring(1);
    } else if (!formattedPhone.startsWith('254')) {
      formattedPhone = '254' + formattedPhone;
    }

    let message;
    if (type === 'registration') {
      message = `Welcome to Cleaning School Kenya! Your verification OTP is: ${otp}. Valid for 10 minutes. Do not share this code.`;
    } else if (type === 'forgot_password') {
      message = `Cleaning School Kenya: Your password reset OTP is: ${otp}. Valid for 10 minutes. If you didn't request this, please ignore.`;
    } else {
      message = `Your Cleaning School Kenya OTP is: ${otp}. Valid for 10 minutes.`;
    }

    // OnFon Mobile API endpoint
    const response = await axios.post(
      'https://api.onfonmedia.co.ke/v1/sms/SendBulkSMS',
      {
        SenderId: onfonSenderId,
        MessageParameters: [
          {
            Number: formattedPhone,
            Text: message
          }
        ],
        ApiKey: onfonApiKey,
        ClientId: onfonClientId
      },
      {
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('OnFon SMS sent successfully:', response.data);
    return { success: true, data: response.data };
  } catch (error) {
    console.error('Error sending SMS via OnFon:', error.response?.data || error.message);
    return { success: false, error: error.message };
  }
};

// Create and send OTP
const createAndSendOTP = async (email, phone, type, method) => {
  try {
    // Generate OTP
    const otp = generateOTP();
    
    // Delete any existing unverified OTPs for this email and type
    await OTP.deleteMany({ email, type, verified: false });
    
    // Create new OTP record
    const otpRecord = await OTP.create({
      email,
      phone,
      otp,
      type,
      method,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000) // 10 minutes
    });

    // Send OTP based on method
    let sendResult;
    if (method === 'email') {
      sendResult = await sendOTPEmail(email, otp, type);
    } else if (method === 'sms') {
      if (!phone) {
        return { success: false, message: 'Phone number is required for SMS verification' };
      }
      sendResult = await sendOTPSMS(phone, otp, type);
    }

    if (!sendResult.success) {
      // Delete the OTP record if sending failed
      await OTP.findByIdAndDelete(otpRecord._id);
      return { success: false, message: `Failed to send OTP via ${method}` };
    }

    return {
      success: true,
      message: `OTP sent successfully via ${method}`,
      otpId: otpRecord._id
    };
  } catch (error) {
    console.error('Error creating and sending OTP:', error);
    return { success: false, message: 'Failed to create OTP', error: error.message };
  }
};

// Verify OTP
const verifyOTP = async (email, otp, type) => {
  try {
    const otpRecord = await OTP.findOne({
      email,
      type,
      verified: false,
      expiresAt: { $gt: new Date() }
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      return { success: false, message: 'OTP expired or not found' };
    }

    // Check attempts
    if (otpRecord.attempts >= 5) {
      return { success: false, message: 'Maximum verification attempts exceeded. Please request a new OTP.' };
    }

    // Increment attempts
    otpRecord.attempts += 1;
    await otpRecord.save();

    // Verify OTP
    if (otpRecord.otp !== otp) {
      return { 
        success: false, 
        message: 'Invalid OTP', 
        attemptsLeft: 5 - otpRecord.attempts 
      };
    }

    // Mark as verified
    otpRecord.verified = true;
    await otpRecord.save();

    return { success: true, message: 'OTP verified successfully' };
  } catch (error) {
    console.error('Error verifying OTP:', error);
    return { success: false, message: 'Failed to verify OTP', error: error.message };
  }
};

// Resend OTP
const resendOTP = async (email, type, method) => {
  try {
    // Find the most recent OTP record
    const lastOTP = await OTP.findOne({ email, type }).sort({ createdAt: -1 });
    
    if (!lastOTP) {
      return { success: false, message: 'No previous OTP request found' };
    }

    // Check if last OTP was sent less than 1 minute ago
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    if (lastOTP.createdAt > oneMinuteAgo) {
      return { 
        success: false, 
        message: 'Please wait before requesting a new OTP',
        waitTime: Math.ceil((lastOTP.createdAt.getTime() - oneMinuteAgo.getTime()) / 1000)
      };
    }

    // Create and send new OTP
    return await createAndSendOTP(email, lastOTP.phone, type, method);
  } catch (error) {
    console.error('Error resending OTP:', error);
    return { success: false, message: 'Failed to resend OTP', error: error.message };
  }
};

module.exports = {
  generateOTP,
  sendOTPEmail,
  sendOTPSMS,
  createAndSendOTP,
  verifyOTP,
  resendOTP
};
