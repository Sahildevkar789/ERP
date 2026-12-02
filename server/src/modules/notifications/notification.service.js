const ApiError = require('../../utils/ApiError');
const { Notification } = require('../../models');

async function listNotifications(companyId, userId, query = {}) {
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const baseFilter = {
    companyId,
    status: 'active',
    $or: [{ userId: null }, { userId }],
  };

  const [notifications, unreadCount] = await Promise.all([
    Notification.find(baseFilter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    Notification.countDocuments({
      ...baseFilter,
      isRead: false,
    }),
  ]);

  return {
    notifications: notifications.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      severity: n.severity,
      title: n.title,
      message: n.message,
      isRead: n.isRead,
      readAt: n.readAt,
      createdAt: n.createdAt,
    })),
    unreadCount,
  };
}

async function markAsRead(companyId, userId, notificationId) {
  const updated = await Notification.findOneAndUpdate(
    {
      _id: notificationId,
      companyId,
      $or: [{ userId: null }, { userId }],
    },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new ApiError(404, 'Notification not found');
  }

  return updated;
}

async function markAllAsRead(companyId, userId) {
  await Notification.updateMany(
    {
      companyId,
      isRead: false,
      $or: [{ userId: null }, { userId }],
    },
    { $set: { isRead: true, readAt: new Date() } }
  );
}

module.exports = {
  listNotifications,
  markAsRead,
  markAllAsRead,
};
