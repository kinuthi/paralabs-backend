const Notification = require('../models/Notification');

// Create notification
const createNotification = async (userId, type, title, message, data = {}) => {
  try {
    const notification = await Notification.create({
      user: userId,
      type,
      title,
      message,
      data
    });
    return notification;
  } catch (error) {
    console.error('Create notification error:', error);
    return null;
  }
};

// Notification types and templates
const notificationTemplates = {
  enrollment: (courseName) => ({
    title: 'New Enrollment',
    message: `You have successfully enrolled in ${courseName}`
  }),
  course_approved: (courseName) => ({
    title: 'Course Approved',
    message: `Your course "${courseName}" has been approved and is now live!`
  }),
  course_rejected: (courseName, reason) => ({
    title: 'Course Rejected',
    message: `Your course "${courseName}" was rejected. Reason: ${reason}`
  }),
  new_course: (courseName, tutorName) => ({
    title: 'New Course Available',
    message: `${tutorName} has published a new course: ${courseName}`
  }),
  payment_success: (courseName, amount) => ({
    title: 'Payment Successful',
    message: `Your payment of KES ${amount} for ${courseName} was successful`
  }),
  course_completed: (courseName) => ({
    title: 'Course Completed',
    message: `Congratulations! You have completed ${courseName}`
  }),
  new_review: (courseName, rating) => ({
    title: 'New Review',
    message: `Your course "${courseName}" received a ${rating}-star review`
  }),
  role_changed: (newRole) => ({
    title: 'Role Updated',
    message: `Your role has been updated to ${newRole}`
  }),
  system: (message) => ({
    title: 'System Notification',
    message
  })
};

// Send notification
const sendNotification = async (userId, type, data) => {
  const template = notificationTemplates[type];
  if (!template) {
    console.error(`Unknown notification type: ${type}`);
    return null;
  }

  const { title, message } = typeof template === 'function' 
    ? template(...Object.values(data))
    : template;

  return await createNotification(userId, type, title, message, data);
};

// Bulk send notifications
const sendBulkNotifications = async (userIds, type, data) => {
  const promises = userIds.map(userId => sendNotification(userId, type, data));
  return await Promise.all(promises);
};

module.exports = {
  createNotification,
  sendNotification,
  sendBulkNotifications,
  notificationTemplates
};
