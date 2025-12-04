const Notification = require('../models/Notification');
const User = require('../models/User');
const axios = require('axios');

const notificationMessages = {
  enrollment: {
    title: 'Course Enrollment',
    message: (data) => `You have successfully enrolled in "${data.courseTitle}"`,
    emailSubject: (data) => `Successfully Enrolled - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #2E7D32 0%, #66BB6A 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .button { display: inline-block; padding: 12px 30px; background: #2E7D32; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🎉 Enrollment Successful!</h1>
          </div>
          <div class="content">
            <h2>Hello ${userName}!</h2>
            <p>Congratulations! You have successfully enrolled in:</p>
            <h3 style="color: #2E7D32;">${data.courseTitle}</h3>
            <p>You can now start learning at your own pace. Access your course materials, complete lessons, and earn your certificate upon completion.</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/courses/${data.courseId}" class="button">Start Learning</a>
            <p>Best regards,<br>Cleaning School Kenya Team</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  course_approved: {
    title: 'Course Approved',
    message: (data) => `Your course "${data.courseTitle}" has been approved and is now published!`,
    emailSubject: (data) => `Course Approved - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #2E7D32 0%, #66BB6A 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .success-box { background: #E8F5E9; border-left: 4px solid #4CAF50; padding: 15px; margin: 20px 0; border-radius: 4px; }
          .button { display: inline-block; padding: 12px 30px; background: #2E7D32; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>✅ Course Approved!</h1>
          </div>
          <div class="content">
            <h2>Great news, ${userName}!</h2>
            <p>Your course has been approved by our admin team and is now live on the platform!</p>
            <div class="success-box">
              <strong>${data.courseTitle}</strong> is now published and available to students.
            </div>
            <p>Students can now discover, enroll, and learn from your course. You can track enrollments and student progress from your tutor dashboard.</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/courses/${data.courseId}" class="button">View Course</a>
            <p>Keep up the great work!</p>
            <p>Best regards,<br>Cleaning School Kenya Team</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  course_rejected: {
    title: 'Course Rejected',
    message: (data) => `Your course "${data.courseTitle}" was rejected. Reason: ${data.reason}`,
    emailSubject: (data) => `Course Needs Revision - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #D32F2F 0%, #F44336 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .warning-box { background: #FFF3CD; border-left: 4px solid #FFC107; padding: 15px; margin: 20px 0; border-radius: 4px; }
          .button { display: inline-block; padding: 12px 30px; background: #D32F2F; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Course Needs Revision</h1>
          </div>
          <div class="content">
            <h2>Hello ${userName},</h2>
            <p>Your course submission requires some improvements before it can be published.</p>
            <div class="warning-box">
              <strong>Course:</strong> ${data.courseTitle}<br>
              <strong>Reason:</strong> ${data.reason}
            </div>
            <p>Please review the feedback and make the necessary changes. Once updated, you can resubmit your course for approval.</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/tutor/courses" class="button">Edit Course</a>
            <p>If you have any questions, feel free to contact our support team.</p>
            <p>Best regards,<br>Cleaning School Kenya Team</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  course_pending_approval: {
    title: 'New Course Pending Approval',
    message: (data) => `${data.tutorName} has submitted "${data.courseTitle}" for approval`,
    emailSubject: (data) => `New Course Awaiting Approval - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1976D2 0%, #42A5F5 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .info-box { background: #E3F2FD; border-left: 4px solid #2196F3; padding: 15px; margin: 20px 0; border-radius: 4px; }
          .button { display: inline-block; padding: 12px 30px; background: #1976D2; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>📚 New Course Submission</h1>
          </div>
          <div class="content">
            <h2>Hello ${userName},</h2>
            <p>A new course has been submitted for your review:</p>
            <div class="info-box">
              <strong>Course:</strong> ${data.courseTitle}<br>
              <strong>Tutor:</strong> ${data.tutorName}
            </div>
            <p>Please review the course content and approve or reject it with appropriate feedback.</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/admin/pending-courses" class="button">Review Course</a>
            <p>Best regards,<br>Cleaning School Kenya System</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  course_completed: {
    title: 'Congratulations!',
    message: (data) => `You have completed "${data.courseTitle}"! Your certificate is now available.`,
    emailSubject: (data) => `Congratulations! Course Completed - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #F57C00 0%, #FFB74D 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .celebration { text-align: center; font-size: 60px; margin: 20px 0; }
          .certificate-box { background: white; border: 3px solid #F57C00; padding: 20px; margin: 20px 0; border-radius: 8px; text-align: center; }
          .button { display: inline-block; padding: 12px 30px; background: #F57C00; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🎉 Congratulations!</h1>
            <p>You've Completed the Course</p>
          </div>
          <div class="content">
            <div class="celebration">🏆</div>
            <h2>Amazing, ${userName}!</h2>
            <p>You have successfully completed:</p>
            <div class="certificate-box">
              <h3 style="color: #F57C00; margin: 0;">${data.courseTitle}</h3>
              <p style="margin: 10px 0 0 0;">Your NITA-accredited certificate is ready!</p>
            </div>
            <p>You can now download your certificate and add it to your professional portfolio. Share your achievement with friends and colleagues!</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/my-courses" class="button">Download Certificate</a>
            <p>Keep learning and growing with us!</p>
            <p>Best regards,<br>Cleaning School Kenya Team</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  student_completed_course: {
    title: 'Student Completed Course',
    message: (data) => `${data.studentName} has completed your course "${data.courseTitle}"`,
    emailSubject: (data) => `Student Completed Your Course - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #2E7D32 0%, #66BB6A 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .success-box { background: #E8F5E9; border-left: 4px solid #4CAF50; padding: 15px; margin: 20px 0; border-radius: 4px; }
          .button { display: inline-block; padding: 12px 30px; background: #2E7D32; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🎓 Student Achievement!</h1>
          </div>
          <div class="content">
            <h2>Hello ${userName},</h2>
            <p>Great news! One of your students has successfully completed your course:</p>
            <div class="success-box">
              <strong>Student:</strong> ${data.studentName}<br>
              <strong>Course:</strong> ${data.courseTitle}
            </div>
            <p>This is a testament to the quality of your teaching. Keep up the excellent work in helping students achieve their learning goals!</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/tutor/analytics" class="button">View Analytics</a>
            <p>Best regards,<br>Cleaning School Kenya Team</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  payment_success: {
    title: 'Payment Successful',
    message: (data) => `Your payment of KES ${data.amount} for "${data.courseTitle}" was successful`,
    emailSubject: (data) => `Payment Confirmed - ${data.courseTitle}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #2E7D32 0%, #66BB6A 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .receipt-box { background: white; border: 2px solid #2E7D32; padding: 20px; margin: 20px 0; border-radius: 8px; }
          .button { display: inline-block; padding: 12px 30px; background: #2E7D32; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>✅ Payment Successful</h1>
          </div>
          <div class="content">
            <h2>Hello ${userName},</h2>
            <p>Your payment has been processed successfully!</p>
            <div class="receipt-box">
              <h3 style="margin-top: 0;">Payment Receipt</h3>
              <p><strong>Course:</strong> ${data.courseTitle}</p>
              <p><strong>Amount:</strong> KES ${data.amount}</p>
              <p><strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
            </div>
            <p>You can now access all course materials and start learning immediately.</p>
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/courses/${data.courseId}" class="button">Start Learning</a>
            <p>Best regards,<br>Cleaning School Kenya Team</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  },
  contact_message: {
    title: 'New Contact Message',
    message: (data) => `${data.name} sent a message: "${data.subject}"`,
    emailSubject: (data) => `New Contact Message - ${data.subject}`,
    emailTemplate: (data, userName) => `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1976D2 0%, #42A5F5 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .message-box { background: white; border-left: 4px solid #1976D2; padding: 20px; margin: 20px 0; border-radius: 4px; }
          .info-row { padding: 8px 0; border-bottom: 1px solid #eee; }
          .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>📧 New Contact Message</h1>
          </div>
          <div class="content">
            <h2>Hello ${userName},</h2>
            <p>You have received a new contact message from the website:</p>
            
            <div class="message-box">
              <div class="info-row">
                <strong>From:</strong> ${data.name}
              </div>
              <div class="info-row">
                <strong>Email:</strong> ${data.email}
              </div>
              <div class="info-row">
                <strong>Subject:</strong> ${data.subject}
              </div>
            </div>
            
            <h3>Message:</h3>
            <div class="message-box">
              <p>${data.message}</p>
            </div>
            
            <p style="margin-top: 20px; color: #666; font-size: 14px;">
              Please respond to this inquiry at your earliest convenience by replying to: ${data.email}
            </p>
            
            <p>Best regards,<br>Cleaning School Kenya System</p>
          </div>
          <div class="footer">
            <p>&copy; 2025 Cleaning School Kenya. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  }
};

// Send email via Brevo
const sendEmail = async (email, subject, htmlContent) => {
  try {
    const brevoApiKey = process.env.BREVO_API_KEY;
    
    if (!brevoApiKey) {
      console.error('BREVO_API_KEY not configured');
      return { success: false, error: 'Email service not configured' };
    }

    const response = await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: {
          name: 'Cleaning School Kenya',
          email: process.env.BREVO_SENDER_EMAIL || 'noreply@cleaningschool.co.ke'
        },
        to: [{ email }],
        subject,
        htmlContent
      },
      {
        headers: {
          'api-key': brevoApiKey,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('✅ Email sent successfully to:', email);
    return { success: true, messageId: response.data.messageId };
  } catch (error) {
    console.error('❌ Error sending email:', error.response?.data || error.message);
    return { success: false, error: error.message };
  }
};

exports.sendNotification = async (userId, type, data = {}) => {
  try {
    const config = notificationMessages[type];
    
    if (!config) {
      console.error(`Unknown notification type: ${type}`);
      return;
    }

    // Get user details
    const user = await User.findById(userId);
    if (!user) {
      console.error(`User not found: ${userId}`);
      return;
    }

    // Create in-app notification
    const notification = await Notification.create({
      user: userId,
      type,
      title: config.title,
      message: config.message(data),
      data
    });

    console.log(`✅ In-app notification sent to user ${userId}: ${type}`);

    // Send email notification
    try {
      const emailSubject = config.emailSubject(data);
      const emailContent = config.emailTemplate(data, user.name);
      await sendEmail(user.email, emailSubject, emailContent);
    } catch (emailError) {
      console.error('Error sending email notification:', emailError);
      // Don't fail the entire notification if email fails
    }

    return notification;
  } catch (error) {
    console.error('Error sending notification:', error);
    throw error;
  }
};

exports.sendBulkNotifications = async (userIds, type, data = {}) => {
  try {
    const config = notificationMessages[type];
    
    if (!config) {
      console.error(`Unknown notification type: ${type}`);
      return;
    }

    // Get all users
    const users = await User.find({ _id: { $in: userIds } });

    // Create in-app notifications
    const notifications = userIds.map(userId => ({
      user: userId,
      type,
      title: config.title,
      message: config.message(data),
      data
    }));

    await Notification.insertMany(notifications);
    console.log(`✅ Bulk in-app notifications sent to ${userIds.length} users: ${type}`);

    // Send email notifications
    const emailSubject = config.emailSubject(data);
    for (const user of users) {
      try {
        const emailContent = config.emailTemplate(data, user.name);
        await sendEmail(user.email, emailSubject, emailContent);
      } catch (emailError) {
        console.error(`Error sending email to ${user.email}:`, emailError);
        // Continue with other emails
      }
    }
  } catch (error) {
    console.error('Error sending bulk notifications:', error);
    throw error;
  }
};
